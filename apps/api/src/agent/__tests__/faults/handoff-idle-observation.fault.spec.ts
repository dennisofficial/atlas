import { execFileSync } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { EMessageOrigin, type RecordEvent } from '@dltech/atlas-core'
import { INBOX_KIND_MESSAGE } from '@dltech/atlas-protocol'
import { expect } from 'bun:test'

import type { HostKnobs, HostProcess } from '../../testing/fault-rig'
import { describeHandoff, waitUntil, type HandoffContext } from '../../testing/handoff-suite'

const RUN = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
const PROMPT = `IDLE-OBSERVE-HANDOFF-${RUN} write the world`
const NEW_PROMPT = `IDLE-OBSERVE-NEXT-${RUN} write the next world`
const A_TEXT = `IDLE-OBSERVE-A-${RUN} wrote the world`
const B_TEXT = `IDLE-OBSERVE-B-${RUN} wrote the next world`
const A_BRANCH = 'main'
const B_BRANCH = 'after-handoff'
const GATE = 'observe-gate'
const A_CALL = 'ca'
const B_CALL = 'cb'
const A_FILE = 'world-a.txt'
const B_FILE = 'world-b.txt'
const A_RUNS = 'a-runs'
const B_RUNS = 'b-runs'

const KNOBS: HostKnobs = { observeGateFile: GATE }

const git = (args: { cwd: string; argv: readonly string[] }): string =>
  execFileSync('git', [...args.argv], { cwd: args.cwd, stdio: 'pipe' })
    .toString()
    .trim()

const seedRepoOf = (workspace: string): void => {
  git({ cwd: workspace, argv: ['init', '-b', A_BRANCH] })
  git({ cwd: workspace, argv: ['config', 'user.email', 'handoff@example.com'] })
  git({ cwd: workspace, argv: ['config', 'user.name', 'handoff'] })
  writeFileSync(join(workspace, 'seed.txt'), 'seed\n')
  git({ cwd: workspace, argv: ['add', 'seed.txt'] })
  git({ cwd: workspace, argv: ['commit', '-m', 'seed'] })
}

const commitCommand = (args: {
  workspace: string
  branch?: string
  file: string
  runs: string
}): string =>
  [
    `cd ${args.workspace}`,
    ...(args.branch === undefined ? [] : [`git checkout -q -b ${args.branch}`]),
    `printf '%s\\n' ${args.file} > ${args.file}`,
    `echo ${args.file} >> ${args.runs}`,
    `git add ${args.file}`,
    `git commit -q -m '${args.file}'`,
  ].join(' && ')

const ofType = <T extends RecordEvent['type']>(args: {
  events: readonly RecordEvent[]
  type: T
}): Extract<RecordEvent, { type: T }>[] =>
  args.events.filter(
    (event): event is Extract<RecordEvent, { type: T }> => event.type === args.type,
  )

const recordOf = async (ctx: HandoffContext): Promise<RecordEvent[]> =>
  (await ctx.record()).map((row) => row.event as RecordEvent)

const observedOfRepo = async (
  ctx: HandoffContext,
): Promise<Extract<RecordEvent, { type: 'branches-observed' }>[]> =>
  ofType({ events: await recordOf(ctx), type: 'branches-observed' }).filter(
    (event) => resolve(event.repo) === resolve(ctx.workspace),
  )

const latestObservation = (
  observations: readonly Extract<RecordEvent, { type: 'branches-observed' }>[],
): Extract<RecordEvent, { type: 'branches-observed' }> | undefined => observations.at(-1)

const heldBy = async (args: { ctx: HandoffContext; label: string }): Promise<boolean> => {
  const current = await args.ctx.rig.plane.currentLease({ sessionId: args.ctx.sessionId })
  if (!current.live) return false
  return (await args.ctx.rig.labelOf(current.lease.holderHostId)) === args.label
}

const branchShaOf = (observation: {
  branches: { name: string; sha: string }[]
}): string | undefined => observation.branches.find((branch) => branch.name === B_BRANCH)?.sha

describeHandoff({
  name: 'a pending final observation keeps the lease until a fresh snapshot is ready',
  prompt: PROMPT,
  podRestart: 'survives',

  takeOverScripts({ sessionId, ctx }) {
    return {
      [`${sessionId}#${NEW_PROMPT}@host-b`]: [
        {
          calls: [
            {
              callId: B_CALL,
              name: 'bash',
              input: {
                description: 'write the next world',
                command: commitCommand({
                  workspace: ctx.workspace,
                  branch: B_BRANCH,
                  file: B_FILE,
                  runs: ctx.path(B_RUNS),
                }),
              },
            },
          ],
        },
        { text: B_TEXT },
      ],
    }
  },

  async start(ctx): Promise<HostProcess> {
    seedRepoOf(ctx.workspace)
    const gate = ctx.path(GATE)
    const aRuns = ctx.path(A_RUNS)
    const hostA = await ctx.rig.spawnHost({
      label: 'host-a',
      daemonUrl: ctx.daemon.url,
      workspace: ctx.workspace,
      knobs: KNOBS,
      scripts: {
        [`${ctx.sessionId}#${PROMPT}@host-a`]: [
          {
            calls: [
              {
                callId: A_CALL,
                name: 'bash',
                input: {
                  description: 'write the world',
                  command: commitCommand({
                    workspace: ctx.workspace,
                    file: A_FILE,
                    runs: aRuns,
                  }),
                },
              },
            ],
          },
          { text: A_TEXT },
        ],
      },
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
    await waitUntil({
      what: 'host A to finish its first turn',
      check: async () => ofType({ events: await recordOf(ctx), type: 'turn-ended' }).length >= 1,
      timeoutMs: 60_000,
    })
    await waitUntil({
      what: 'the final observation to reach the gate',
      check: async () => existsSync(`${gate}.entered`),
      timeoutMs: 60_000,
    })
    await waitUntil({
      what: 'the branch watch to record the world host A committed',
      check: async () => latestObservation(await observedOfRepo(ctx))?.head === A_BRANCH,
      timeoutMs: 60_000,
    })
    expect(await heldBy({ ctx, label: 'host-a' })).toBe(true)
    return hostA
  },

  async wake(ctx) {
    await ctx.rig.plane.post({
      sessionId: ctx.sessionId,
      kind: INBOX_KIND_MESSAGE,
      payload: JSON.stringify({ text: NEW_PROMPT, via: EMessageOrigin.Operator }),
    })
    await ctx.rig.wake(ctx.sessionId)
  },

  async inFlight(ctx) {
    expect(ctx.runCount(A_RUNS)).toBe(1)
    expect(existsSync(join(ctx.workspace, A_FILE))).toBe(true)
    await waitUntil({
      what: 'host B to own the session the pending observation held',
      check: () => heldBy({ ctx, label: 'host-b' }),
      timeoutMs: 60_000,
    })
  },

  async release(ctx) {
    writeFileSync(ctx.path(GATE), 'go')
  },

  async settled(ctx) {
    await waitUntil({
      what: 'host B to commit the next world and answer its turn',
      check: async () =>
        ofType({ events: await recordOf(ctx), type: 'assistant-said' }).some((event) =>
          JSON.stringify(event).includes(B_TEXT),
        ),
      timeoutMs: 60_000,
    })
    const bSha = git({ cwd: ctx.workspace, argv: ['rev-parse', B_BRANCH] })
    await waitUntil({
      what: 'the latest observation to carry the branch host B committed',
      check: async () => {
        const latest = latestObservation(await observedOfRepo(ctx))
        return latest?.head === B_BRANCH && branchShaOf(latest) === bSha
      },
      timeoutMs: 60_000,
    })
    await waitUntil({
      what: 'the session to go idle once the fresh observation is final',
      check: async () => !(await ctx.rig.plane.currentLease({ sessionId: ctx.sessionId })).live,
      timeoutMs: 60_000,
    })
    expect(ctx.runCount(A_RUNS)).toBe(1)
    expect(latestObservation(await observedOfRepo(ctx))?.head).toBe(B_BRANCH)
  },

  async runs(ctx) {
    return ctx.runCount(B_RUNS)
  },
})
