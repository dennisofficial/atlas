import { MAX_BATCH_BYTES } from './http'
import type { DurableLogRow, RemoteEvent } from './types'

const TOO_LARGE_TEXT = 'A stored event was too large to send.'

export const byteLengthOf = (value: unknown): number =>
  new TextEncoder().encode(JSON.stringify(value)).byteLength

export const bytesOf = (event: RemoteEvent): number => byteLengthOf(event)

export const envelopeBytesOf = (args: { streamId: string; epoch: string; seq: number }): number =>
  byteLengthOf({
    streamId: args.streamId,
    epoch: args.epoch,
    seq: args.seq,
    events: [],
  })

const markerOf = (row: DurableLogRow): RemoteEvent => ({
  type: 'stream-error',
  id: `oversized:${row.id ?? String(row.seq)}`,
  message: TOO_LARGE_TEXT,
  dropped: 1,
  seq: row.seq,
})

/** Split live events into bodies the receiver accepts, by serialized bytes. */
export const liveBatchesOf = (args: {
  events: readonly RemoteEvent[]
  streamId: string
  epoch: string
  firstSeq: number
}): RemoteEvent[][] => {
  const batches: RemoteEvent[][] = []
  let current: RemoteEvent[] = []
  let bytes = envelopeBytesOf({ ...args, seq: args.firstSeq })
  for (const event of args.events) {
    const eventBytes = bytesOf(event) + 1
    if (current.length > 0 && bytes + eventBytes > MAX_BATCH_BYTES) {
      batches.push(current)
      current = []
      bytes = envelopeBytesOf({ ...args, seq: args.firstSeq + batches.length })
    }
    current.push(event)
    bytes += eventBytes
  }
  if (current.length > 0) batches.push(current)
  return batches
}

export type RowPlan = {
  events: RemoteEvent[]
  /** The last row this batch accounts for, whether or not it produced an event. */
  lastSeq: number
  dropped: number
}

/** Build one durable batch that fits the receiver, marking a single row too large to send. */
export const planRowsOf = (args: {
  rows: readonly DurableLogRow[]
  cursor: number
  streamId: string
  epoch: string
  seq: number
  convert: (rows: readonly DurableLogRow[]) => RemoteEvent[]
}): RowPlan => {
  const events: RemoteEvent[] = []
  let lastSeq = args.cursor
  let dropped = 0
  let bytes = envelopeBytesOf(args)
  for (const row of args.rows) {
    const rowEvents = args.convert([row])
    if (rowEvents.length === 0) {
      lastSeq = row.seq
      continue
    }
    const rowBytes = rowEvents.reduce((sum, event) => sum + bytesOf(event) + 1, 0)
    if (bytes + rowBytes > MAX_BATCH_BYTES) {
      if (events.length > 0) break
      const marker = markerOf(row)
      events.push(marker)
      bytes += bytesOf(marker) + 1
      lastSeq = row.seq
      dropped += 1
      continue
    }
    events.push(...rowEvents)
    bytes += rowBytes
    lastSeq = row.seq
  }
  return { events, lastSeq, dropped }
}
