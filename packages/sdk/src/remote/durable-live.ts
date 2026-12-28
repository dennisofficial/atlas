import { bytesOf } from './durable-batches'
import { isEndEvent, type Outward } from './durable-outward'
import { truncatedEventOf, type EventTruncationOptions } from '../truncate'
import type { RemoteEvent } from './types'

const NO_ROW = 0
const EVERY_ROW = Number.MAX_SAFE_INTEGER

export type LiveItem = {
  event: RemoteEvent
  bytes: number
  /** The seq of the last log row the agent announced before this event. */
  after: number
}

/** The live tail the sink holds while the store catches up: bounded in bytes, sent best-effort. */
export type LiveTail = {
  /** Note a log row the agent announced, so later live events follow it. */
  announce(event: RemoteEvent): void
  push(event: RemoteEvent): void
  items(): readonly LiveItem[]
  take(count: number): void
  bytes(): number
  /** The last row that may leave while the redactor holds live text back. */
  rowLimit(): number
  /** Queue the text the redactor still holds, when no block or turn end will release it. */
  release(): void
}

const rowSeqOf = (event: RemoteEvent): number | undefined => event.seq ?? event.event?.seq

export const liveTailOf = (args: {
  outward: Outward
  maxBufferBytes: number
  truncation: EventTruncationOptions
  counters: { dropped: number }
}): LiveTail => {
  const { outward, counters } = args
  const queue: LiveItem[] = []
  let held = 0
  let announced: number | undefined
  let heldAfter = NO_ROW

  const enqueue = (item: { event: RemoteEvent; after: number }): void => {
    const event = truncatedEventOf(item.event, args.truncation)
    const bytes = bytesOf(event)
    if (held + bytes > args.maxBufferBytes) {
      counters.dropped += 1
      return
    }
    queue.push({ event, bytes, after: item.after })
    held += bytes
  }

  return {
    announce(event) {
      const seq = rowSeqOf(event)
      if (seq !== undefined) announced = Math.max(announced ?? seq, seq)
    },
    push(event) {
      const wasHolding = outward.egress.holding()
      for (const item of outward.ofLive(event)) {
        const ends = isEndEvent(item)
        const position = announced ?? (ends ? EVERY_ROW : NO_ROW)
        enqueue({ event: item, after: wasHolding && !ends ? heldAfter : position })
      }
      if (!wasHolding && outward.egress.holding()) heldAfter = announced ?? NO_ROW
    },
    items: () => queue,
    take(count) {
      for (const item of queue.splice(0, count)) held -= item.bytes
    },
    bytes: () => held,
    rowLimit: () => (outward.egress.holding() ? heldAfter : EVERY_ROW),
    release() {
      for (const event of outward.egress.flush())
        enqueue({ event: event as RemoteEvent, after: heldAfter })
    },
  }
}
