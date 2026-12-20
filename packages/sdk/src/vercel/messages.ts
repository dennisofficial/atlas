import type { RecordEvent } from '@dltech/atlas-core'

import type { ChatMessage } from './chat-types'
import { projectChat } from './chat-projection'
import { redactMessages } from './message-redaction'
import {
  rowOf,
  statusOfRows,
  type StoredRow,
  type UiEvent,
  type UiStreamOptions,
  type UiStreamSource,
} from './ui-chunks'

const asUiEvent = (item: { type: string }): UiEvent => item as unknown as UiEvent

const isRecordRow = (row: StoredRow): row is RecordEvent =>
  'seq' in row && typeof row.seq === 'number' && 'id' in row

const recordOf = (item: { type: string }): RecordEvent | undefined => {
  const row = rowOf(asUiEvent(item))
  return row !== undefined && isRecordRow(row) ? row : undefined
}

const itemsOf = async function* (events: UiStreamSource): AsyncGenerator<{ type: string }> {
  if (Array.isArray(events)) {
    yield* events
    return
  }
  if (Symbol.asyncIterator in events) {
    for await (const item of events) yield item
    return
  }
  yield* events
}

/**
 * Read stored thread rows, stored remote events or a live stream to the end, and return the
 * messages `restoreChat` returns for the same thread and options, user messages included.
 */
export const uiMessagesOf = async (
  events: UiStreamSource,
  options: UiStreamOptions = {},
): Promise<ChatMessage[]> => {
  const rows: RecordEvent[] = []
  for await (const item of itemsOf(events)) {
    const row = recordOf(item)
    if (row !== undefined) rows.push(row)
  }
  const status = options.status ?? statusOfRows(rows)
  const { messages } = projectChat({ rows, status, options })
  if (options.redact === undefined) return messages
  return redactMessages({ messages, redact: options.redact })
}
