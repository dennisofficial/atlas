import { bytesOf, liveBatchesOf } from './durable-batches'
import { isEndEvent } from './durable-outward'
import { truncatedEventOf, type EventTruncationOptions } from '../truncate'
import type { RemoteBatch, RemoteEvent } from './types'

/** The live tail the sink holds while the store catches up: bounded in bytes, posted best-effort. */
export type LiveQueue = {
  enqueue(event: RemoteEvent): void
  take(count?: number): RemoteEvent[]
  size(): number
  bytes(): number
  /** Live events wait for a leading `turn-end`; a durable read does not run past them. */
  waiting(): boolean
  /** The index of the first `turn-end` in the queue, or -1. */
  endAt(): number
  post(events: readonly RemoteEvent[]): Promise<void>
  seq(): number
  next(): void
}

export const liveQueueOf = (args: {
  streamId: string
  epoch: string
  maxBufferBytes: number
  truncation: EventTruncationOptions
  counters: { batches: number; events: number; dropped: number }
  postOnce(batch: RemoteBatch): Promise<boolean>
  closed: () => boolean
}): LiveQueue => {
  const queue: RemoteEvent[] = []
  let held = 0
  let sequence = 0

  const take = (count = queue.length): RemoteEvent[] => {
    const events = queue.splice(0, count)
    for (const event of events) held -= bytesOf(event)
    if (queue.length === 0) held = 0
    return events
  }

  return {
    enqueue: (event) => {
      const cut = truncatedEventOf(event, args.truncation)
      if (held + bytesOf(cut) > args.maxBufferBytes) {
        args.counters.dropped += 1
        return
      }
      queue.push(cut)
      held += bytesOf(cut)
    },
    take,
    size: () => queue.length,
    bytes: () => held,
    waiting: () => queue.length > 0 && queue.findIndex(isEndEvent) !== 0,
    endAt: () => queue.findIndex(isEndEvent),
    post: async (events) => {
      const batches = liveBatchesOf({
        events,
        streamId: args.streamId,
        epoch: args.epoch,
        firstSeq: sequence,
      })
      for (const eventsOfBatch of batches) {
        if (args.closed()) return
        const batch: RemoteBatch = {
          streamId: args.streamId,
          epoch: args.epoch,
          seq: sequence,
          events: eventsOfBatch,
        }
        sequence += 1
        if (await args.postOnce(batch)) {
          args.counters.batches += 1
          args.counters.events += eventsOfBatch.length
        } else {
          args.counters.dropped += eventsOfBatch.length
        }
      }
    },
    seq: () => sequence,
    next: () => {
      sequence += 1
    },
  }
}
