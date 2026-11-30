import type { EventDraft } from '../../../events/body'
import type { RecordEvent } from '../../event'
import type { InboxEntry } from '../../inbox'
import { INBOX_KIND_EVENT, inboxEventOf } from '../../inbox-event'
import { pendingInputsOf, type PendingInputsState } from '../../pending-inputs'

export const holdsEnding = (input: EventDraft): boolean =>
  input.type === 'agent-ended' && input.held === true

export const heldEndingIdsFrom = (args: {
  entries: readonly InboxEntry[]
  pending: PendingInputsState
  childrenRunning: number
}): ReadonlySet<number> => {
  const ids = new Set<number>()
  if (args.childrenRunning === 0) return ids

  for (const entry of args.entries) {
    if (entry.kind !== INBOX_KIND_EVENT) continue
    const read = inboxEventOf(entry.payload)
    if (read.ok && holdsEnding(read.event)) ids.add(entry.inboxId)
  }
  for (const pendingInput of args.pending.pending) {
    if (pendingInput.event !== undefined && holdsEnding(pendingInput.event)) {
      ids.add(pendingInput.inboxId)
    }
  }
  return ids
}

export const heldEndingIdsOf = (args: {
  entries: readonly InboxEntry[]
  recordEvents: readonly RecordEvent[]
  childrenRunning: number
}): ReadonlySet<number> =>
  heldEndingIdsFrom({
    entries: args.entries,
    pending: pendingInputsOf(args.recordEvents),
    childrenRunning: args.childrenRunning,
  })
