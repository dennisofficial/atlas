import { deriveStatus } from '../record/views/derive-status'
import { messageAfterFailureOf } from '../record/views/failure-message'
import type { SessionViewState } from '../record/views/session-view'
import { ESessionStatus } from '../record/views/status-types'

const FAILED_STATUSES: ReadonlySet<ESessionStatus> = new Set([
  ESessionStatus.Failed,
  ESessionStatus.StartFailed,
  ESessionStatus.SetupFailed,
])

type FailureFacts = Pick<SessionViewState, 'facts' | 'pending' | 'failure'>

const hasFailed = (args: { state: FailureFacts; now: string }): boolean => {
  if (args.state.facts.openTurn !== null) return false
  const status = deriveStatus({
    facts: args.state.facts,
    live: true,
    queuedSince: null,
    pending: args.state.pending,
    messageAfterFailure: messageAfterFailureOf(args.state.failure),
    now: args.now,
  })
  return FAILED_STATUSES.has(status.state)
}

export const sessionJustFailed = (args: {
  before: FailureFacts
  after: FailureFacts
  now: string
}): boolean =>
  hasFailed({ state: args.after, now: args.now }) &&
  !hasFailed({ state: args.before, now: args.now })
