import { EWakeFailure, EWakeStage, WakeFailedError, type WakeFailureReport } from '../wake-failure'
import type { Agent37InstanceIds } from './agent37-instances'
import type { Agent37Instance, Agent37Status, Agent37StatusReason } from './agent37-types'

// https://www.agent37.com/docs/agents-api/instances/object.md — `status_reason` is the most recent
// lifecycle failure and lingers after Agent37 has moved on, so it names a failed start only when
// the instance failed outright or went back to sleep once Agent37 had stamped it.
const FAILED_STATUSES: ReadonlySet<string> = new Set(['failed', 'error'])
const ASLEEP_STATUSES: ReadonlySet<string> = new Set(['sleeping', 'stopped'])

const secondsOf = (ms: number): number => Math.floor(ms / 1000)

const failedReasonOf = (reason: Agent37StatusReason | null | undefined): Agent37StatusReason =>
  reason ?? { code: 'failed', message: 'Agent37 reports the instance failed' }

export const agent37StartFailureOf = (args: {
  status: string
  reason: Agent37StatusReason | null | undefined
  enteredStatusAtMs: number | undefined
}): Agent37StatusReason | null => {
  if (FAILED_STATUSES.has(args.status)) return failedReasonOf(args.reason)
  if (!ASLEEP_STATUSES.has(args.status)) return null
  const reason = args.reason
  if (reason === null || reason === undefined) return null
  if (args.enteredStatusAtMs === undefined || reason.at === undefined) return null
  return reason.at >= secondsOf(args.enteredStatusAtMs) ? reason : null
}

// https://www.agent37.com/docs/agents-api/instances/object.md — `slept_at` is the epoch second the
// instance went to sleep, so an instance that goes back to sleep during the wake entered that
// status when it slept, not when the wake began.
export const agent37EnteredStatusAtMsOf = (args: {
  instance: Agent37Instance
  wakeStartedAtMs: number | undefined
}): number | undefined => {
  const sleptAt = args.instance.slept_at
  const sleptAtMs = sleptAt === undefined || sleptAt === null ? undefined : sleptAt * 1000
  const known = [args.wakeStartedAtMs, sleptAtMs].filter((at): at is number => at !== undefined)
  return known.length === 0 ? undefined : Math.max(...known)
}

const operationOf = (reason: Agent37StatusReason): string =>
  reason.operation === undefined ? `(${reason.code})` : `(${reason.code} on ${reason.operation})`

export const agent37FailedNoteOf = (reason: Agent37StatusReason): string =>
  reason.message ?? reason.detail ?? 'Agent37 did not say why'

export const agent37FailedMessageOf = (reason: Agent37StatusReason): string =>
  `Agent37 could not start this sandbox ${operationOf(reason)}: ${agent37FailedNoteOf(
    reason,
  )} Your files are safe. Retry, or send a message to try again`

export const agent37WakeFailureOf = (args: {
  instance: Agent37Instance
  elapsedMs: number
  readStartedAt?: string | undefined
  wakeStartedAtMs?: number | undefined
}): WakeFailedError | null => {
  const reason = agent37StartFailureOf({
    status: args.instance.status,
    reason: args.instance.status_reason,
    enteredStatusAtMs: agent37EnteredStatusAtMsOf({
      instance: args.instance,
      wakeStartedAtMs: args.wakeStartedAtMs,
    }),
  })
  if (reason === null) return null
  const message = agent37FailedMessageOf(reason)
  return new WakeFailedError({
    message,
    report: {
      reason: EWakeFailure.Provider,
      stage: EWakeStage.Instance,
      instanceId: args.instance.id,
      elapsedMs: Math.round(args.elapsedMs),
      retries: 0,
      lastStatus: undefined,
      lastCode: reason.code,
      error: message,
      sandboxReason: agent37FailedNoteOf(reason),
      sandboxStatus: args.instance.status,
      ...(args.readStartedAt === undefined ? {} : { readStartedAt: args.readStartedAt }),
    },
  })
}

const SEEDED_STATUS_OF: Readonly<Record<string, Agent37Status>> = {
  failed: 'failed',
  error: 'failed',
  sleeping: 'sleeping',
  stopped: 'stopped',
}

export const seedFailedStartOf = async (args: {
  instances: Agent37InstanceIds
  podSessionId: string
  report: WakeFailureReport
}): Promise<void> => {
  const reason = args.report.sandboxReason
  if (reason === undefined) return
  const status =
    args.report.sandboxStatus === undefined
      ? undefined
      : SEEDED_STATUS_OF[args.report.sandboxStatus]
  if (status === undefined) return
  await args.instances.seedStatus({
    podSessionId: args.podSessionId,
    instanceId: args.report.instanceId,
    status,
    at: args.report.readStartedAt ?? new Date().toISOString(),
    reason,
  })
}
