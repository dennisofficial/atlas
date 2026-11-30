import type { RecordEvent } from '../../event'
import { isMessageInputKind } from '../../input-events'

const isPostedMessage = (
  event: RecordEvent,
): event is Extract<RecordEvent, { type: 'input-posted' }> =>
  event.type === 'input-posted' && isMessageInputKind(event.kind)

export const firstPostedMessageOf = (events: readonly RecordEvent[]): number | undefined =>
  events.find(isPostedMessage)?.inboxId
