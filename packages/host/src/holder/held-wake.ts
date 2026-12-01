import { ETurnStatus } from '@dltech/atlas-agent'
import { ESandboxWakeOutcome, ESandboxWakeStage, type IdPort, type RunId } from '@dltech/atlas-core'
import type { LogPort } from '@dltech/atlas-observability'

import type { WorkspaceGate } from '../calls/workspace-gate'
import { ELastWake, type HostTimers, type SandboxWakeWatch } from './ports'
import type { AppendBody } from './record/append-drafts'
import { FAILED_BY_HOST, turnEndingOf, type ETurnAborted, type TurnEnding } from './turn-boundary'

export const WAKE_VISIBLE_AFTER_MS = 2_000
export const INSTANCE_ID_WAIT_MS = 2_000

export enum EWakeWait {
  Ready = 'ready',
  Failed = 'failed',
  Aborted = 'aborted',
}

export type WakeWaitResult =
  | { state: EWakeWait.Ready }
  | { state: EWakeWait.Failed; message: string }
  | { state: EWakeWait.Aborted }

const READY: WakeWaitResult = { state: EWakeWait.Ready }

export const wakeEndingOf = (args: {
  woke: Exclude<WakeWaitResult, { state: EWakeWait.Ready }>
  aborted: ETurnAborted
  runId: RunId
}): TurnEnding | null =>
  args.woke.state === EWakeWait.Failed
    ? FAILED_BY_HOST
    : turnEndingOf({
        outcome: { status: ETurnStatus.Interrupted, runId: args.runId, committed: false },
        aborted: args.aborted,
      })

const lingersPast = (args: {
  gate: WorkspaceGate
  timers: HostTimers
  signal: AbortSignal
}): Promise<boolean> =>
  new Promise<boolean>((resolve) => {
    if (args.signal.aborted) return resolve(false)
    const finish = (lingers: boolean): void => {
      args.timers.clearTimeout(timer)
      args.signal.removeEventListener('abort', handleAbort)
      resolve(lingers)
    }
    const handleAbort = (): void => finish(false)
    const timer = args.timers.setTimeout(() => finish(true), WAKE_VISIBLE_AFTER_MS)
    args.signal.addEventListener('abort', handleAbort, { once: true })
    void args.gate.wait(args.signal).then(() => finish(false))
  })

const instanceIdWithin = (args: {
  watch: SandboxWakeWatch
  timers: HostTimers
  signal: AbortSignal
}): Promise<string | undefined> =>
  new Promise<string | undefined>((resolve) => {
    if (args.signal.aborted) return resolve(undefined)
    const finish = (instanceId: string | undefined): void => {
      args.timers.clearTimeout(timer)
      args.signal.removeEventListener('abort', handleAbort)
      resolve(instanceId)
    }
    const handleAbort = (): void => finish(undefined)
    const timer = args.timers.setTimeout(() => finish(undefined), INSTANCE_ID_WAIT_MS)
    args.signal.addEventListener('abort', handleAbort, { once: true })
    args.watch.instanceId().then(finish, () => finish(undefined))
  })

const stageOf = (watch: SandboxWakeWatch): ESandboxWakeStage =>
  watch.lastWake() === ELastWake.Ok ? ESandboxWakeStage.Setup : ESandboxWakeStage.Wake

export const wakeReportOf = (args: {
  stage?: ESandboxWakeStage | undefined
  sessionId: string
  provider: string
  instanceId: string | undefined
  startedAtMs: number
  endedAtMs: number
  reason: string
}): string =>
  [
    args.stage === ESandboxWakeStage.Setup ? 'Sandbox setup failed' : 'Sandbox wake failed',
    `Session: ${args.sessionId}`,
    `Provider: ${args.provider}`,
    `Instance: ${args.instanceId ?? 'unknown'}`,
    `Wake started: ${new Date(args.startedAtMs).toISOString()}`,
    `Wake ended: ${new Date(args.endedAtMs).toISOString()}`,
    `Waited: ${Math.round((args.endedAtMs - args.startedAtMs) / 1000)} s`,
    `Error: ${args.reason}`,
  ].join('\n')

export const awaitSandboxWake = async (args: {
  sessionId: string
  watch: SandboxWakeWatch | undefined
  gate: WorkspaceGate | undefined
  signal: AbortSignal
  timers: HostTimers
  ids: IdPort
  inboxHead?: number | undefined
  append(drafts: readonly AppendBody[]): Promise<void>
  log?: LogPort | undefined
}): Promise<WakeWaitResult> => {
  const { watch, gate } = args
  if (watch === undefined || gate === undefined) return READY
  if (gate.settled === 'prepared') return READY
  const startedAtMs = args.timers.now()
  const wakeId = `wake-${String(args.ids.nextEventId())}`
  const instanceIdPending = instanceIdWithin({ watch, timers: args.timers, signal: args.signal })
  let announced = false
  const announce = async (): Promise<void> => {
    announced = true
    const instanceId = await instanceIdPending
    await args.append([
      {
        type: 'sandbox-wake-started',
        wakeId,
        provider: watch.provider,
        wakeStartedAt: new Date(startedAtMs).toISOString(),
        ...(instanceId === undefined ? {} : { instanceId }),
      },
    ])
  }
  const lingers =
    gate.settled === 'pending' &&
    (await lingersPast({ gate, timers: args.timers, signal: args.signal }))
  if (lingers) await announce()
  const outcome = await gate.wait(args.signal)
  if (outcome.state === 'aborted') return { state: EWakeWait.Aborted }
  const endedAtMs = args.timers.now()
  const durationMs = Math.max(0, endedAtMs - startedAtMs)
  if (outcome.state === 'prepared') {
    if (announced) {
      await args.append([
        { type: 'sandbox-wake-ended', wakeId, outcome: ESandboxWakeOutcome.Ready, durationMs },
      ])
    }
    return READY
  }
  if (!announced) await announce()
  const stage = stageOf(watch)
  const instanceId = await instanceIdPending
  const report = wakeReportOf({
    stage,
    sessionId: args.sessionId,
    provider: watch.provider,
    instanceId,
    startedAtMs,
    endedAtMs,
    reason: outcome.message,
  })
  await args.append([
    {
      type: 'sandbox-wake-ended',
      wakeId,
      outcome: ESandboxWakeOutcome.Failed,
      durationMs,
      reason: outcome.message,
      report,
      stage,
      ...(args.inboxHead === undefined ? {} : { inboxHead: args.inboxHead }),
    },
  ])
  args.log?.error({
    source: 'sandbox.wake-report',
    message: report,
    data: {
      sessionId: args.sessionId,
      provider: watch.provider,
      instanceId,
      durationMs,
      reason: outcome.message,
      stage,
    },
  })
  return { state: EWakeWait.Failed, message: outcome.message }
}
