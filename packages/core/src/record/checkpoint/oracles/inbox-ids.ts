import type { ThreadId } from '../../../events/ids'
import { EInputConsumed, type RecordEvent } from '../../event'
import type { InboxEntry } from '../../inbox'
import { isMessageInputKind } from '../../input-events'
import {
  pendingInputsOf,
  pendingMessagesOf,
  pendingNoticesOf,
  type PendingInputsState,
} from '../../pending-inputs'

export const logPendingInputIdsOf = (events: readonly RecordEvent[]): number[] => {
  const pending = pendingInputsOf(events)
  return [...pendingMessagesOf(pending), ...pendingNoticesOf(pending)].map((entry) => entry.inboxId)
}

export const logPendingNoticeIdsOf = (events: readonly RecordEvent[]): number[] =>
  pendingNoticesOf(pendingInputsOf(events)).map((entry) => entry.inboxId)

export const podResizedNoticeIdsOf = (events: readonly RecordEvent[]): ReadonlySet<number> =>
  new Set(
    events.flatMap((event) =>
      event.type === 'input-posted' && event.event?.type === 'pod-resized' ? [event.inboxId] : [],
    ),
  )

const onThread = (args: { entry: InboxEntry; threadId: ThreadId }): boolean =>
  args.entry.threadId === null || args.entry.threadId === args.threadId

export const queuedPromptAtFrom = (args: {
  entries: readonly InboxEntry[]
  pending: PendingInputsState
  threadId: ThreadId
}): string | undefined => {
  const posted = new Map<number, string>()
  for (const entry of args.entries) {
    if (!isMessageInputKind(entry.kind)) continue
    if (!onThread({ entry, threadId: args.threadId })) continue
    posted.set(entry.inboxId, entry.postedAt)
  }
  for (const input of pendingMessagesOf(args.pending)) {
    posted.set(input.inboxId, input.at)
  }
  const oldest = [...posted.entries()].sort(([left], [right]) => left - right)[0]
  return oldest?.[1]
}

export const queuedPromptAtOf = (args: {
  entries: readonly InboxEntry[]
  events: readonly RecordEvent[]
  threadId: ThreadId
}): string | undefined =>
  queuedPromptAtFrom({
    entries: args.entries,
    pending: pendingInputsOf(args.events),
    threadId: args.threadId,
  })

export const stopSettledPromptOf = (events: readonly RecordEvent[]): boolean => {
  let lastPrompt = -1
  let lastStop = -1
  for (const event of events) {
    if (event.type === 'user-said' || event.type === 'nudge' || event.type === 'resume-marked')
      lastPrompt = event.seq
    else if (event.type === 'input-consumed' && event.consumed === EInputConsumed.Stop) {
      lastStop = event.seq
    }
  }
  return lastPrompt >= 0 && lastStop > lastPrompt
}
