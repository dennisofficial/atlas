import { EWakeFailure, EWakeStage, WakeFailedError, type WakeFailureReport } from '../wake-failure'
import type { Agent37InstanceIds } from './agent37-instances'
import type { Agent37Instance, Agent37StatusReason } from './agent37-types'

// https://www.agent37.com/docs/agents-api/instances — a `waking` instance that carries a
// `status_reason` is one Agent37 has already given up on: every lifecycle call answers 409
// `try_again` or 400 until Agent37 itself settles it, so a wake that keeps polling burns its
// budget against a host operation that already timed out.
const FAILING_WAKE_STATUSES: ReadonlySet<string> = new Set(['starting', 'waking'])
const ASLEEP_STATUSES: ReadonlySet<string> = new Set(['sleeping', 'stopped'])

// A reason on an asleep instance is only this wake's failure when Agent37 stamped it after the wake
// began: a wake that starts with the instance asleep is a start call, and a reason left from an
// earlier start must not stop it.
export const agent37WakeReasonOf = (args: {
  instance: Agent37Instance
  wakeStartedAtMs?: number | undefined
}): Agent37StatusReason | null => {
  const reason = args.instance.status_reason
  if (reason === null || reason === undefined) return null
  if (FAILING_WAKE_STATUSES.has(args.instance.status)) return reason
  if (!ASLEEP_STATUSES.has(args.instance.status)) return null
  if (args.wakeStartedAtMs === undefined || reason.at === undefined) return null
  return reason.at * 1000 >= args.wakeStartedAtMs ? reason : null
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
  const reason = agent37WakeReasonOf({
    instance: args.instance,
    ...(args.wakeStartedAtMs === undefined ? {} : { wakeStartedAtMs: args.wakeStartedAtMs }),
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
      ...(args.readStartedAt === undefined ? {} : { readStartedAt: args.readStartedAt }),
    },
  })
}

export const seedFailedStartOf = async (args: {
  instances: Agent37InstanceIds
  podSessionId: string
  report: WakeFailureReport
}): Promise<void> => {
  const reason = args.report.sandboxReason
  if (reason === undefined) return
  await args.instances.seedStatus({
    podSessionId: args.podSessionId,
    status: 'waking',
    at: args.report.readStartedAt ?? new Date().toISOString(),
    reason,
  })
}
