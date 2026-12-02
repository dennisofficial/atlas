import { EWakeFailure, EWakeStage, WakeFailedError, type WakeFailureReport } from '../wake-failure'
import type { Agent37InstanceIds } from './agent37-instances'
import type { Agent37Instance, Agent37StatusReason } from './agent37-types'

// https://www.agent37.com/docs/agents-api/instances — a `waking` instance that carries a
// `status_reason` is one Agent37 has already given up on: every lifecycle call answers 409
// `try_again` or 400 until Agent37 itself settles it, so a wake that keeps polling burns its
// budget against a host operation that already timed out.
const FAILING_WAKE_STATUSES: ReadonlySet<string> = new Set(['starting', 'waking'])

export const agent37WakeReasonOf = (instance: Agent37Instance): Agent37StatusReason | null =>
  FAILING_WAKE_STATUSES.has(instance.status) ? (instance.status_reason ?? null) : null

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
}): WakeFailedError | null => {
  const reason = agent37WakeReasonOf(args.instance)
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
