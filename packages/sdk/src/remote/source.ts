import type { RemoteEvent } from './types'

export type EventSourceOptions = {
  /** The events already stored for a stream, oldest first. */
  stored: Iterable<RemoteEvent> | AsyncIterable<RemoteEvent>
  /** Events that arrive after the stored ones, such as `remoteEvents(...)`. */
  live?: AsyncIterable<RemoteEvent> | undefined
}

/**
 * Project stored events, then an optional live tail. Pass it to `toUIMessageStream` or
 * `uiMessagesOf` to draw a sandboxed run that has several turns in its log.
 */
export const eventSource = async function* (
  options: EventSourceOptions,
): AsyncGenerator<RemoteEvent> {
  for await (const event of options.stored) yield event
  if (options.live === undefined) return
  for await (const event of options.live) yield event
}
