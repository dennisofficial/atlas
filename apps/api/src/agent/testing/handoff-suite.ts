import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { SpawnFile } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { DRAIN_HANDOFF_BUDGET_MS } from '@dltech/atlas-host'
import type { ScriptedModelStep } from '@dltech/atlas-agent/testing'

import { startRig, type FaultRig, type HostKnobs, type HostProcess } from './fault-rig'
import { handoffFailureOf } from './handoff-failure'
import { contextFor, freshWorkspaceOf, type HandoffContext } from './handoff-context'
import { hasTakenOver } from './rig-claim-wait'

export type { HandoffContext } from './handoff-context'

const REDIS_URL = process.env.ATLAS_TEST_REDIS_URL

/** longer than the pod's own budget for an effect it runs (60 s), so a slow pod start is not read as a hang */
export const POD_EFFECT_WAIT_MS = 90_000

/** for `drainAbortCapMs` when host A's work never settles, so a clean drain always waits out the whole cap */
export const UNSETTLED_DRAIN_ABORT_CAP_MS = 500

const SCENARIO_TIMEOUT_MS = 2 * POD_EFFECT_WAIT_MS

/** a clean drain may spend the whole in-flight cap before it hands back, so its case outlives that cap */
const DRAIN_CASE_TIMEOUT_MS = DRAIN_HANDOFF_BUDGET_MS + POD_EFFECT_WAIT_MS

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms)
  })

export const waitUntil = async (args: {
  check: () => Promise<boolean>
  timeoutMs?: number
  what: string
}): Promise<void> => {
  const deadline = Date.now() + (args.timeoutMs ?? 30_000)
  while (Date.now() < deadline) {
    if (await args.check()) return
    await sleep(150)
  }
  throw new Error(`timed out waiting for ${args.what}`)
}

export enum EHandoffFault {
  Drain = 'drain',
  Kill = 'sigkill',
  PodRestart = 'pod-restart',
}

export type HandoffScenario = {
  name: string
  /**
   * the operator message the session starts with; `null` starts a session with no prompt and wakes
   * its pod the way the panel's play press does, so the wake itself is the work under test
   */
  prompt?: string | null
  files?: readonly SpawnFile[] | undefined
  /** whether the workspace is already prepared when the session starts (default true) */
  prepared?: boolean
  /** the sandbox instance the seeded workspace-prepared event names, when the workspace is prepared */
  preparedInstanceId?: string
  /** what the pod runs as the setup script; the work under test when the scenario is a setup */
  setupScript?: string
  /** seeds the session as a teammate whose spawner is `spawnerSessionIdOf(sessionId)` */
  teammate?: boolean
  /** host knobs both hosts get, so the handover runs the same configuration */
  knobs?: HostKnobs
  takeOverScripts?(args: {
    sessionId: string
    ctx: HandoffContext
  }): Record<string, ScriptedModelStep[]>
  /** begins the work on host A, and waits until it is really in flight */
  start(ctx: HandoffContext): Promise<HostProcess>
  /** runs once host A is gone and before host B starts */
  hostGone?(args: { ctx: HandoffContext; fault: EHandoffFault }): Promise<void>
  /** runs once host B is up and before it claims: fault the pod link here so the takeover meets it down */
  beforeClaim?(ctx: HandoffContext, hostB: HostProcess): Promise<void>
  /** wakes a session that waits for the operator and wants no holder until then */
  wake?(ctx: HandoffContext): Promise<void>
  /** the record still says the work is in flight, after another host took the session over */
  inFlight(ctx: HandoffContext): Promise<void>
  /** lets the work finish */
  release(ctx: HandoffContext): Promise<void>
  /** the record shows the work finished, and only once */
  settled(ctx: HandoffContext): Promise<void>
  /** how many times the work ran */
  runs(ctx: HandoffContext): Promise<number>
  /** after the pod itself restarted: the work did not finish, and never ran again */
  interrupted?(ctx: HandoffContext): Promise<void>
  /** what a host-side effect keeps across a pod restart: it finishes, and only once, on the new bootId */
  podRestart?: 'survives'
}

/**
 * Proves that work which outlives a turn or a prepare — a background setup script, a bash call —
 * keeps running on the pod and is collected exactly once whichever host takes the session over:
 *
 * - host A drains cleanly mid-work;
 * - host A is SIGKILLed mid-work;
 * - the pod restarts mid-work: the call is gone, so the record says it was interrupted and the
 *   work is never run a second time (only when the scenario supplies `interrupted`);
 * - the pod restarts mid-work under a host-side effect, which is not pod work: it survives the new
 *   bootId and finishes exactly once (only when the scenario is declared `podRestart: 'survives'`).
 *
 * Every case starts its own rig, pod and workspace, because a setup script leaves markers in the
 * workspace that a later case must not inherit.
 */
export const describeHandoff = (scenario: HandoffScenario): void => {
  describe.skipIf(REDIS_URL === undefined)(`handoff: ${scenario.name}`, () => {
    const runId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
    const testDb = useTestDatabase()

    const fresh = async (args: {
      rig: FaultRig
      root: string
      slug: string
    }): Promise<HandoffContext> => {
      const workspace = freshWorkspaceOf({ root: args.root, slug: args.slug })
      const sessionId = `handoff-${args.slug}-${runId}`
      const prompt = scenario.prompt === undefined ? 'do the work' : scenario.prompt
      const threadId = await args.rig.newSession({
        sessionId,
        ...(prompt === null ? {} : { text: prompt }),
        prepared: scenario.prepared !== false,
        ...(scenario.preparedInstanceId === undefined
          ? {}
          : { preparedInstanceId: scenario.preparedInstanceId }),
        ...(scenario.files === undefined ? {} : { files: scenario.files }),
        ...(scenario.teammate === true ? { teammate: true } : {}),
      })
      if (prompt === null) await args.rig.wakePod(sessionId)
      const daemon = await args.rig.spawnDaemonFor({ sessionId })
      return contextFor({
        rig: args.rig,
        sessionId,
        threadId,
        daemon,
        workspace,
      })
    }

    const takeOver = async (args: {
      ctx: HandoffContext
      fault: EHandoffFault
    }): Promise<HostProcess> => {
      const { ctx } = args
      await scenario.hostGone?.(args)
      await scenario.wake?.(ctx)
      const { lease } = await ctx.rig.plane.currentLease({ sessionId: ctx.sessionId })
      const hostB = await ctx.rig.spawnHost({
        label: 'host-b',
        daemonUrl: ctx.daemon.url,
        workspace: ctx.workspace,
        scripts: scenario.takeOverScripts?.({ sessionId: ctx.sessionId, ctx }) ?? {
          [ctx.sessionId]: [{ text: 'host b finished' }],
        },
        ...(scenario.setupScript === undefined ? {} : { setupScript: scenario.setupScript }),
        ...(scenario.knobs === undefined ? {} : { knobs: scenario.knobs }),
      })
      await scenario.beforeClaim?.(ctx, hostB)
      if (hasTakenOver({ host: hostB, sessionId: ctx.sessionId })) return hostB
      await ctx.rig.claim({
        sessionId: ctx.sessionId,
        label: 'host-b',
        timeoutMs: POD_EFFECT_WAIT_MS,
        epochBefore: lease.epoch,
      })
      return hostB
    }

    const withRig = async <T>(work: (rig: FaultRig, root: string) => Promise<T>): Promise<T> => {
      const root = mkdtempSync(join(tmpdir(), `atlas-handoff-${runId}-`))
      const rig = await startRig({
        databaseUrl: testDb().url,
        redisUrl: REDIS_URL ?? '',
        ...(scenario.setupScript === undefined ? {} : { setupScript: scenario.setupScript }),
      })
      try {
        return await work(rig, root)
      } finally {
        await rig.stop()
        rmSync(root, { recursive: true, force: true })
      }
    }

    const collectOnce = async (ctx: HandoffContext): Promise<void> => {
      await scenario.inFlight(ctx)
      await scenario.release(ctx)
      await scenario.settled(ctx)
      expect(await scenario.runs(ctx)).toBe(1)
    }

    const killAndRestartPod = async (args: {
      ctx: HandoffContext
      hostA: HostProcess
    }): Promise<string> => {
      const before = args.ctx.daemon.bootId
      args.hostA.kill('SIGKILL')
      await args.hostA.exited
      await args.ctx.daemon.restart({ keepHome: true })
      return before
    }

    const ownFault = async (args: {
      fault: EHandoffFault.Drain | EHandoffFault.Kill
      apply(ctx: HandoffContext, hostA: HostProcess): Promise<void>
    }): Promise<void> =>
      withRig(async (rig, root) => {
        const ctx = await fresh({ rig, root, slug: args.fault })
        const hostA = await scenario.start(ctx)
        await args.apply(ctx, hostA)
        const hostB = await takeOver({ ctx, fault: args.fault })
        try {
          await collectOnce(ctx)
        } catch (error: unknown) {
          throw new Error(
            `${error instanceof Error ? error.message : String(error)}\n${await handoffFailureOf({ ctx, hosts: [hostA, hostB] })}`,
          )
        }
      })

    it(
      'survives host A draining cleanly mid-work',
      async () => {
        await ownFault({
          fault: EHandoffFault.Drain,
          apply: async (_ctx, hostA) => {
            hostA.kill('SIGTERM')
            await hostA.exited
          },
        })
      },
      DRAIN_CASE_TIMEOUT_MS,
    )

    it(
      'survives host A being SIGKILLed mid-work',
      async () => {
        await ownFault({
          fault: EHandoffFault.Kill,
          apply: async (_ctx, hostA) => {
            hostA.kill('SIGKILL')
            await hostA.exited
          },
        })
      },
      SCENARIO_TIMEOUT_MS,
    )

    it.skipIf(scenario.interrupted === undefined)(
      'reports the work interrupted, and never reruns it, when the pod restarts mid-work',
      async () =>
        withRig(async (rig, root) => {
          const ctx = await fresh({ rig, root, slug: 'restart' })
          const hostA = await scenario.start(ctx)
          await killAndRestartPod({ ctx, hostA })
          const hostB = await takeOver({ ctx, fault: EHandoffFault.PodRestart })
          try {
            // give the new holder time to re-join the call and find it gone from the pod
            await sleep(1_000)
            if (scenario.interrupted !== undefined) await scenario.interrupted(ctx)
            expect(await scenario.runs(ctx)).toBe(1)
          } catch (error: unknown) {
            throw new Error(
              `${error instanceof Error ? error.message : String(error)}\n${await handoffFailureOf({ ctx, hosts: [hostB] })}`,
            )
          }
        }),
      SCENARIO_TIMEOUT_MS,
    )

    it.skipIf(scenario.podRestart !== 'survives')(
      'survives the pod restarting mid-work',
      async () =>
        withRig(async (rig, root) => {
          const ctx = await fresh({ rig, root, slug: 'pod-restart' })
          const hostA = await scenario.start(ctx)
          const before = await killAndRestartPod({ ctx, hostA })
          expect(ctx.daemon.bootId).not.toBe(before)
          const hostB = await takeOver({ ctx, fault: EHandoffFault.PodRestart })
          try {
            await collectOnce(ctx)
          } catch (error: unknown) {
            throw new Error(
              `${error instanceof Error ? error.message : String(error)}\n${await handoffFailureOf({ ctx, hosts: [hostA, hostB] })}`,
            )
          }
        }),
      SCENARIO_TIMEOUT_MS,
    )
  })
}
