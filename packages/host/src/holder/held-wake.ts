import { ETurnStatus } from '@dltech/atlas-agent'
import {
  ESandboxWakeFailure,
  ESandboxWakeOutcome,
  ESandboxWakeStage,
  sleepAgeLabelOf,
  type IdPort,
  type RunId,
} from '@dltech/atlas-core'
import type { LogPort } from '@dltech/atlas-observability'

import { EPodWait, type WorkspaceGate } from '../calls/workspace-gate'
import { ELastWake, type HostTimers, type SandboxWakeWatch } from './ports'
import type { AppendBody } from './record/append-drafts'
import { FAILED_BY_HOST, turnEndingOf, type ETurnAborted, type TurnEnding } from './turn-boundary'

export const WAKE_VISIBLE_AFTER_MS = 2_000
export const INSTANCE_ID_WAIT_MS = 2_000
export const SLEEP_AGE_WAIT_MS = 2_000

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
    void args.gate.waitForPod(args.signal).then(() => finish(false))
  })

const within = <T>(args: {
  ask: () => Promise<T>
  fallback: T
  ms: number
  timers: HostTimers
  signal: AbortSignal
}): Promise<T> =>
  new Promise<T>((resolve) => {
    if (args.signal.aborted) return resolve(args.fallback)
    const finish = (value: T): void => {
      args.timers.clearTimeout(timer)
      args.signal.removeEventListener('abort', handleAbort)
      resolve(value)
    }
    const handleAbort = (): void => finish(args.fallback)
    const timer = args.timers.setTimeout(() => finish(args.fallback), args.ms)
    args.signal.addEventListener('abort', handleAbort, { once: true })
    try {
      args.ask().then(finish, () => finish(args.fallback))
    } catch {
      finish(args.fallback)
    }
  })

const instanceIdWithin = (args: {
  watch: SandboxWakeWatch
  timers: HostTimers
  signal: AbortSignal
}): Promise<string | undefined> =>
  within({
    ask: () => args.watch.instanceId(),
    fallback: undefined,
    ms: INSTANCE_ID_WAIT_MS,
    timers: args.timers,
    signal: args.signal,
  })

const sleptForMsWithin = (args: {
  watch: SandboxWakeWatch
  timers: HostTimers
  signal: AbortSignal
}): Promise<number | undefined> =>
  within({
    ask: () => args.watch.sleptForMs(),
    fallback: undefined,
    ms: SLEEP_AGE_WAIT_MS,
    timers: args.timers,
    signal: args.signal,
  })

const stageOf = (watch: SandboxWakeWatch): ESandboxWakeStage =>
  watch.lastWake() === ELastWake.Ok ? ESandboxWakeStage.Setup : ESandboxWakeStage.Wake

export const wakeReportOf = (args: {
  stage?: ESandboxWakeStage | undefined
  sessionId: string
  provider: string
  instanceId: string | undefined
  sleptForMs?: number | undefined
  startedAtMs: number
  endedAtMs: number
  reason: string
}): string =>
  [
    args.stage === ESandboxWakeStage.Setup ? 'Sandbox setup failed' : 'Sandbox wake failed',
    `Session: ${args.sessionId}`,
    `Provider: ${args.provider}`,
    `Instance: ${args.instanceId ?? 'unknown'}`,
    ...(args.sleptForMs === undefined ? [] : [`Slept: ${sleepAgeLabelOf(args.sleptForMs)}`]),
    `Wake started: ${new Date(args.startedAtMs).toISOString()}`,
    `Wake ended: ${new Date(args.endedAtMs).toISOString()}`,
    `Waited: ${Math.round((args.endedAtMs - args.startedAtMs) / 1000)} s`,
    `Error: ${args.reason}`,
  ].join('\n')

export type SandboxWakeArgs = {
  sessionId: string
  watch: SandboxWakeWatch | undefined
  gate: WorkspaceGate | undefined
  preparedBefore: boolean
  signal: AbortSignal
  timers: HostTimers
  ids: IdPort
  inboxHead?: number | undefined
  append(drafts: readonly AppendBody[]): Promise<void>
  log?: LogPort | undefined
}

export const awaitSandboxWake = (args: SandboxWakeArgs): Promise<WakeWaitResult> => {
  const { gate } = args
  if (gate === undefined || gate.settled === 'prepared') return sandboxWakeWaitOf(args)
  return (gate.wakeRow ??= sandboxWakeWaitOf(args))
}

const sandboxWakeWaitOf = async (args: SandboxWakeArgs): Promise<WakeWaitResult> => {
  const { watch, gate } = args
  if (watch === undefined || gate === undefined) return READY
  if (gate.settled === 'prepared') return READY
  const startedAtMs = watch.wakeStartedAtMs() ?? args.timers.now()
  const instanceIdPending = instanceIdWithin({ watch, timers: args.timers, signal: args.signal })
  let sleptPending: Promise<number | undefined> | undefined
  const sleptForMs = (): Promise<number | undefined> => {
    sleptPending ??= sleptForMsWithin({ watch, timers: args.timers, signal: args.signal })
    return sleptPending
  }
  let openWakeId: string | undefined
  const startedDraft = async (): Promise<{ wakeId: string; draft: AppendBody }> => {
    const wakeId = `wake-${String(args.ids.nextEventId())}`
    const [instanceId, sleptMs] = await Promise.all([instanceIdPending, sleptForMs()])
    return {
      wakeId,
      draft: {
        type: 'sandbox-wake-started',
        wakeId,
        provider: watch.provider,
        wakeStartedAt: new Date(startedAtMs).toISOString(),
        ...(instanceId === undefined ? {} : { instanceId }),
        ...(sleptMs === undefined ? {} : { sleptForMs: Math.round(sleptMs) }),
      },
    }
  }
  const endReady = async (): Promise<void> => {
    const wakeId = openWakeId
    if (wakeId === undefined) return
    openWakeId = undefined
    const durationMs = Math.max(0, args.timers.now() - startedAtMs)
    await args.append([
      { type: 'sandbox-wake-ended', wakeId, outcome: ESandboxWakeOutcome.Ready, durationMs },
    ])
  }
  const settled = gate.wait(args.signal)
  const lingers =
    args.preparedBefore &&
    gate.settled === 'pending' &&
    (await lingersPast({ gate, timers: args.timers, signal: args.signal }))
  if (lingers) {
    const started = await startedDraft()
    openWakeId = started.wakeId
    await args.append([started.draft])
    if ((await gate.waitForPod(args.signal)) === EPodWait.Up) await endReady()
  }
  const outcome = await settled
  if (outcome.state === 'aborted') return { state: EWakeWait.Aborted }
  const endedAtMs = args.timers.now()
  const durationMs = Math.max(0, endedAtMs - startedAtMs)
  if (outcome.state === 'prepared') {
    await endReady()
    return READY
  }
  const opened: { wakeId: string; draft?: AppendBody } =
    openWakeId === undefined ? await startedDraft() : { wakeId: openWakeId }
  const { wakeId } = opened
  const stage = stageOf(watch)
  const instanceId = await instanceIdPending
  const slept = await sleptForMs()
  const wakeFailure = outcome.wakeFailure
  const report = wakeReportOf({
    stage,
    sessionId: args.sessionId,
    provider: watch.provider,
    instanceId,
    ...(slept === undefined ? {} : { sleptForMs: slept }),
    startedAtMs,
    endedAtMs,
    reason: outcome.message,
  })
  await args.append([
    ...(opened.draft === undefined ? [] : [opened.draft]),
    {
      type: 'sandbox-wake-ended',
      wakeId,
      outcome: ESandboxWakeOutcome.Failed,
      durationMs,
      reason: outcome.message,
      report,
      stage,
      failure: wakeFailure?.failure ?? ESandboxWakeFailure.Error,
      ...(wakeFailure?.sandboxReason === undefined
        ? {}
        : { sandboxReason: wakeFailure.sandboxReason }),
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
