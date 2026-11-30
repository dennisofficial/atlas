import { ETurnStatus } from '@dltech/atlas-agent'
import { ESandboxWakeOutcome, type IdPort, type RunId } from '@dltech/atlas-core'
import type { LogPort } from '@dltech/atlas-observability'

import type { WorkspaceGate } from '../calls/workspace-gate'
import type { HostTimers, SandboxWakeWatch } from './ports'
import type { AppendBody } from './record/append-drafts'
import { FAILED_BY_HOST, turnEndingOf, type ETurnAborted, type TurnEnding } from './turn-boundary'

export const WAKE_VISIBLE_AFTER_MS = 2_000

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
  watch: SandboxWakeWatch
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
    void args.watch.settled.then(() => finish(false))
  })

export const wakeReportOf = (args: {
  sessionId: string
  provider: string
  instanceId: string | undefined
  startedAtMs: number
  endedAtMs: number
  reason: string
}): string =>
  [
    'Sandbox wake failed',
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
  append(drafts: readonly AppendBody[]): Promise<void>
  log?: LogPort | undefined
}): Promise<WakeWaitResult> => {
  const { watch, gate } = args
  if (watch === undefined || gate === undefined) return READY
  if (gate.settled === 'prepared' || !watch.inFlight()) return READY
  const startedAtMs = args.timers.now()
  const wakeId = `wake-${String(args.ids.nextEventId())}`
  const instanceId = await watch.instanceId().catch(() => undefined)
  let announced = false
  const announce = async (): Promise<void> => {
    announced = true
    await args.append([
      {
        type: 'sandbox-wake-started',
        wakeId,
        provider: watch.provider,
        ...(instanceId === undefined ? {} : { instanceId }),
      },
    ])
  }
  if (await lingersPast({ watch, timers: args.timers, signal: args.signal })) await announce()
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
  const report = wakeReportOf({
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
    },
  })
  return { state: EWakeWait.Failed, message: outcome.message }
}
