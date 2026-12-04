import { SandboxUnavailableError } from '@dltech/atlas-host'

import { abortedWake, DAEMON_READY_DEADLINE_MESSAGE } from '../wake-deadline'
import { EWakeFailure, EWakeStage, WakeFailedError, type WakeFailureReport } from '../wake-failure'
import { Agent37Error, liveAgent37Client, type Agent37Client } from './agent37-client'
import type { Agent37RetryPolicy } from './agent37-retry'

export type WakeProgress = {
  instanceId: string | undefined
  attempts: number
  stage: EWakeStage
  last: { status: number; code: string } | undefined
}

export const wakeProgressOf = (): WakeProgress => ({
  instanceId: undefined,
  attempts: 0,
  stage: EWakeStage.Resolve,
  last: undefined,
})

export const agent37WakeClientOf = (args: {
  apiKey: string
  signal: AbortSignal
  progress: WakeProgress
  fetch?: typeof fetch | undefined
  retry?: Agent37RetryPolicy | undefined
}): Agent37Client =>
  liveAgent37Client({
    apiKey: args.apiKey,
    fetch: args.fetch,
    retry: args.retry,
    retryUntil: args.signal,
    onRetry: (report) => {
      args.progress.attempts += 1
      args.progress.last = { status: report.status, code: report.code }
    },
  })

export const wakeDetailOf = (args: { progress: WakeProgress; elapsedMs: number }): string => {
  const { instanceId, attempts, last } = args.progress
  return [
    instanceId === undefined
      ? 'agent37 instance not created yet'
      : `agent37 instance ${instanceId}`,
    `${Math.round(args.elapsedMs / 1000)} s elapsed`,
    ...(last === undefined ? [] : [`${attempts} attempts`, `last ${last.status} ${last.code}`]),
  ].join(', ')
}

export const wakeFailureReportOf = (args: {
  progress: WakeProgress
  elapsedMs: number
  reason: EWakeFailure
  error: string
}): WakeFailureReport => ({
  reason: args.reason,
  stage: args.progress.stage,
  instanceId: args.progress.instanceId,
  elapsedMs: Math.round(args.elapsedMs),
  retries: args.progress.attempts,
  lastStatus: args.progress.last?.status,
  lastCode: args.progress.last?.code,
  error: args.error,
})

export const errorMessageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

export const unavailableReasonOf = (args: { sessionId: string; error: unknown }): string =>
  `sandbox for ${args.sessionId} is unavailable: ${errorMessageOf(args.error)}`

// https://www.agent37.com/docs/agents-api/errors — the account is out of instances or the region is
// out of room; neither is the session's fault, so the reader gets the next step instead of a status.
const CAPACITY_MESSAGES: Record<string, string> = {
  instance_limit_reached:
    'Agent37 is at its instance limit. Archive a few sessions or raise your Agent37 tier, then retry',
  capacity_unavailable: 'Agent37 has no capacity for this sandbox right now. Retry in a minute',
  no_capacity: 'Agent37 has no capacity for this sandbox right now. Retry in a minute',
}

export const capacityMessageOf = (error: unknown): string | undefined =>
  error instanceof Agent37Error ? CAPACITY_MESSAGES[error.code] : undefined

export const agent37AbortedWakeOf = (args: {
  signal: AbortSignal
  progress: WakeProgress
  elapsedMs: () => number
}): Promise<never> =>
  abortedWake({
    signal: args.signal,
    detail: () => wakeDetailOf({ progress: args.progress, elapsedMs: args.elapsedMs() }),
  })

export const agent37DaemonDeadlineOf = (args: {
  progress: WakeProgress
  instanceId: string
  elapsedMs: number
}): WakeFailedError =>
  new WakeFailedError({
    message: DAEMON_READY_DEADLINE_MESSAGE,
    report: wakeFailureReportOf({
      progress: { ...args.progress, instanceId: args.instanceId, stage: EWakeStage.Daemon },
      elapsedMs: args.elapsedMs,
      reason: EWakeFailure.Deadline,
      error: DAEMON_READY_DEADLINE_MESSAGE,
    }),
  })

export const wakeErrorOf = (args: {
  error: unknown
  sessionId: string
  progress: WakeProgress
  elapsedMs: number
  aborted: boolean
}): SandboxUnavailableError => {
  const message =
    capacityMessageOf(args.error) ??
    unavailableReasonOf({ sessionId: args.sessionId, error: args.error })
  if (args.aborted) return new SandboxUnavailableError(message)
  return new WakeFailedError({
    message,
    report: wakeFailureReportOf({
      progress: args.progress,
      elapsedMs: args.elapsedMs,
      reason: EWakeFailure.Error,
      error: errorMessageOf(args.error),
    }),
  })
}
