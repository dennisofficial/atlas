import type { RecordEvent } from '@dltech/atlas-core'

import type { ChatMessage } from './chat-types'
import { projectChat } from './chat-projection'
import { redactMessages } from './message-redaction'
import {
  isRecordRow,
  rowOf,
  rowsOf,
  statusOfRows,
  type UiEvent,
  type UiStreamOptions,
  type UiStreamSource,
} from './ui-chunks'
import { streamNoticeOf } from './stream-notice'

const recordOf = (item: { type: string }): RecordEvent | undefined => {
  const row = rowOf(item as UiEvent)
  return isRecordRow(row) ? row : undefined
}

const itemsOf = async function* (events: UiStreamSource): AsyncGenerator<{ type: string }> {
  if (Symbol.asyncIterator in events) {
    for await (const item of events) yield item
    return
  }
  yield* events
}

const streamedRows = async (
  events: UiStreamSource,
): Promise<{ rows: RecordEvent[]; notices: ChatMessage[] }> => {
  const rows: RecordEvent[] = []
  const notices: ChatMessage[] = []
  let index = 0
  for await (const item of itemsOf(events)) {
    const notice = streamNoticeOf(item)
    if (notice !== undefined) {
      const id = (item as { id?: unknown }).id
      notices.push({
        id: typeof id === 'string' ? `notice-${id}` : `notice-${String(index)}`,
        role: 'assistant',
        parts: [{ type: 'text', text: notice }],
      })
    }
    index += 1
    const row = recordOf(item)
    if (row !== undefined) rows.push(row)
  }
  return { rows, notices }
}

/**
 * Read stored thread rows, stored remote events or a live stream to the end, and return the
 * messages `restoreChat` returns for the same thread and options, user messages included.
 */
export const uiMessagesOf = async (
  events: UiStreamSource,
  options: UiStreamOptions = {},
): Promise<ChatMessage[]> => {
  const read = Array.isArray(events)
    ? { rows: rowsOf(events), notices: [] as ChatMessage[] }
    : await streamedRows(events)
  const status = options.status ?? statusOfRows(read.rows)
  const { messages } = projectChat({ rows: read.rows, status, options })
  const all = [...messages, ...read.notices]
  if (options.redact === undefined) return all
  return redactMessages({ messages: all, redact: options.redact })
}
