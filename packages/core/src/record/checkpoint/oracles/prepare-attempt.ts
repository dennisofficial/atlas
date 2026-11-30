import type { RecordEvent } from '../../event'
import { latestAttemptOf, nextAttemptOf } from '../../workspace-attempts'

export const prepareAttemptOf = (args: {
  events: readonly RecordEvent[]
  resuming: boolean
}): number | undefined =>
  args.resuming ? latestAttemptOf(args.events) || undefined : nextAttemptOf(args.events)
