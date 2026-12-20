import type { RemoteEvent } from './types'

type Stored = { cursor: number; event: RemoteEvent }

export type EventSourceOptions = {
  /** The events already stored for a stream, oldest first, each with the store's ingestion cursor. */
  stored: Iterable<Stored> | AsyncIterable<Stored>
  /**
   * Events that arrive after the stored ones. It gets the last stored cursor, so the tail can
   * resume there. A wrapped event at or below that cursor is dropped as already replayed.
   */
  live?: ((after: number) => AsyncIterable<Stored | RemoteEvent>) | undefined
}

const isStored = (value: Stored | RemoteEvent): value is Stored =>
  'cursor' in value && typeof value.cursor === 'number' && 'event' in value

/**
 * Project stored events, then an optional live tail. Pass it to `toUIMessageStream` or
 * `uiMessagesOf` to draw a sandboxed run that has several turns in its log.
 */
export const eventSource = async function* (
  options: EventSourceOptions,
): AsyncGenerator<RemoteEvent> {
  let cursor = 0
  let seen = false
  for await (const stored of options.stored) {
    cursor = stored.cursor
    seen = true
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
    yield live.event
  }
}
