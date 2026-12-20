import type { RemoteEvent, RemoteStoredEvent } from './types'

export type EventSourceOptions = {
  /** The events already stored for a stream, oldest first, each with the store's cursor. */
  stored: Iterable<RemoteStoredEvent> | AsyncIterable<RemoteStoredEvent>
  /**
   * The cursor the reader already has, so the tail starts there when `stored` is empty. Pass the
   * `after` the page sent on a reconnect. Defaults to the last stored cursor.
   */
  after?: number | undefined
  /**
   * Events that arrive after the stored ones. It gets the last stored cursor, so the tail can
   * resume there. A wrapped event at or below that cursor is dropped as already replayed.
   */
  live?: ((after: number) => AsyncIterable<RemoteStoredEvent | RemoteEvent>) | undefined
  /**
   * Called with the store cursor of each event, just before it is yielded. Keep the number in a
   * variable and pass it as `sseId` to `uiMessageStreamResponse`, so the SSE carries the cursor a
   * browser sends back as `Last-Event-ID` on a reconnect.
   */
  onCursor?: ((cursor: number) => void) | undefined
}

const isStored = (value: RemoteStoredEvent | RemoteEvent): value is RemoteStoredEvent =>
  'cursor' in value && typeof value.cursor === 'number' && 'event' in value

/**
 * Project stored events, then an optional live tail. Pass it to `toUIMessageStream` or
 * `uiMessagesOf` to draw a sandboxed run that has several turns in its log.
 */
export const eventSource = async function* (
  options: EventSourceOptions,
): AsyncGenerator<RemoteEvent> {
  let cursor = options.after ?? 0
  let seen = options.after !== undefined
  for await (const stored of options.stored) {
    cursor = stored.cursor
    seen = true
    options.onCursor?.(cursor)
    yield stored.event
  }
  if (options.live === undefined) return
  for await (const live of options.live(cursor)) {
    if (!isStored(live)) {
      yield live
      continue
    }
    if (seen && live.cursor <= cursor) continue
    cursor = live.cursor
    seen = true
    options.onCursor?.(cursor)
    yield live.event
  }
}
