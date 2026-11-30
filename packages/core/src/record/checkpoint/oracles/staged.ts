import type { EventDraft } from '../../../events/body'
import type { RecordEvent } from '../../event'
import type { InboxEntry } from '../../inbox'
import type { InputMessage } from '../../input-message'
import { isMessageInputKind } from '../../input-events'
import { pendingInputsOf } from '../../pending-inputs'

export type Drainable = {
  entry?: InboxEntry | undefined
  inboxId: number
  message: InputMessage
  posted: boolean
  context?: readonly EventDraft[] | undefined
}

export type StagedDrainable = {
  entry: InboxEntry
  message: InputMessage
  context?: readonly EventDraft[] | undefined
}

export type LoggedMessage = { inboxId: number; message: InputMessage }

export const postedInboxIdsOf = (params: {
  events: readonly RecordEvent[]
}): ReadonlySet<number> => {
  const pending = pendingInputsOf(params.events).pending
  return new Set(pending.map((entry) => entry.inboxId))
}

export const drainOrderOf = (params: {
  staged: readonly StagedDrainable[]
  logged: readonly Drainable[]
  posted: ReadonlySet<number>
}): Drainable[] => {
  const known = new Set(params.staged.map((item) => item.entry.inboxId))
  const logged = params.logged.flatMap((item) => (known.has(item.inboxId) ? [] : [item]))
  const staged = params.staged.map((item) => ({
    entry: item.entry,
    inboxId: item.entry.inboxId,
    message: item.message,
    posted: params.posted.has(item.entry.inboxId),
    ...(item.context === undefined ? {} : { context: item.context }),
  }))
  return [...staged, ...logged].sort((left, right) => left.inboxId - right.inboxId)
}

export const loggedMessagesOf = (params: { events: readonly RecordEvent[] }): LoggedMessage[] =>
  pendingInputsOf(params.events).pending.flatMap((pending) => {
    if (!isMessageInputKind(pending.kind) || pending.message === undefined) return []
    return [{ inboxId: pending.inboxId, message: pending.message }]
  })
