import type { ThreadId } from '../events/ids'
import type { RecordEvent } from '../record/event'
import { credentialRepairOf } from './repair-episode'

export const repairHoldsResume = (args: {
  mainThreadId: ThreadId
  events: readonly RecordEvent[]
}): boolean => credentialRepairOf(args)?.main === true

export function failedRunHoldsResume(args: {
  mainThreadId: ThreadId
  events: readonly RecordEvent[]
}): boolean {
  let failed = false
  for (const event of args.events) {
    if (event.threadId !== args.mainThreadId) continue
    if (event.type === 'run-failed') failed = true
    if (event.type === 'turn-started' || event.type === 'user-said') failed = false
  }
  return failed
}
