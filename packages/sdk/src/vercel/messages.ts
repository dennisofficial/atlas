import { readUIMessageStream } from 'ai'

import type { ChatMessage } from './chat-types'
import { toUIMessageStream } from './ui-stream'
import type { UiStreamOptions, UiStreamSource } from './ui-chunks'

/**
 * Read stored events, or a live stream, into the final UI messages for a server render or a
 * transcript restore. The whole log is projected, so several turns keep every message.
 */
export const uiMessagesOf = async (
  events: UiStreamSource,
  options: UiStreamOptions = {},
): Promise<ChatMessage[]> => {
  const latest = new Map<string, ChatMessage>()
  const order: string[] = []
  for await (const update of readUIMessageStream<ChatMessage>({
    stream: toUIMessageStream(events, options),
  })) {
    if (!latest.has(update.id)) order.push(update.id)
    latest.set(update.id, update)
  }
  return order.flatMap((id) => {
    const message = latest.get(id)
    return message === undefined ? [] : [message]
  })
}
