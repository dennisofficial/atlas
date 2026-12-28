import type { LiveItem } from './durable-live'
import { MAX_BATCH_BYTES } from './http'
import type { DurableLogRow, RemoteEvent } from './types'

const TOO_LARGE_TEXT = 'A stored event was too large to send.'

const byteLengthOf = (value: unknown): number =>
  new TextEncoder().encode(JSON.stringify(value)).byteLength

export const bytesOf = (event: RemoteEvent): number => byteLengthOf(event)

const envelopeBytesOf = (args: { streamId: string; epoch: string; seq: number }): number =>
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

export type BatchPlan = {
  events: RemoteEvent[]
  /** The last row this batch accounts for, whether or not it produced an event. */
  lastSeq: number
  /** The batch carries a row, so it is retried until the receiver takes it. */
  durable: boolean
  /** How many live events this batch takes from the front of the tail. */
  live: number
  dropped: number
}

/**
 * Merge the waiting rows and the live tail into one batch that fits the receiver. A live event goes
 * after every row announced before it, and a row past `rowLimit` waits for the live text held back.
 */
export const planBatchOf = (args: {
  rows: readonly DurableLogRow[]
  /** The log holds rows past the last one in `rows`. */
  more: boolean
  live: readonly LiveItem[]
  /** How many live events waited when the log was read; a later one may follow a row it missed. */
  known: number
  rowLimit: number
  cursor: number
  streamId: string
  epoch: string
  seq: number
  convert: (row: DurableLogRow) => RemoteEvent[]
}): BatchPlan => {
  const plan: BatchPlan = {
    events: [],
    lastSeq: args.cursor,
    durable: false,
    live: 0,
    dropped: 0,
  }
  let bytes = envelopeBytesOf(args)
  let next = 0
  for (;;) {
    const row = args.rows[next]
    const item = args.live[plan.live]
    if (row !== undefined && (item === undefined || row.seq <= item.after)) {
      if (row.seq > args.rowLimit) return plan
      const events = args.convert(row)
      const size = events.reduce((sum, event) => sum + bytesOf(event) + 1, 0)
      const fits = bytes + size <= MAX_BATCH_BYTES
      if (!fits && plan.events.length > 0) return plan
      plan.events.push(...(fits ? events : [markerOf(row)]))
      plan.dropped += fits ? 0 : 1
      bytes += fits ? size : bytesOf(markerOf(row)) + 1
      plan.lastSeq = row.seq
      plan.durable ||= events.length > 0
      next += 1
      continue
    }
    if (item === undefined) return plan
    const unread = args.more || plan.live >= args.known
    if (row === undefined && unread && item.after > plan.lastSeq) return plan
    const fits = bytes + item.bytes + 1 <= MAX_BATCH_BYTES
    if (!fits && plan.events.length > 0) return plan
    plan.live += 1
    if (!fits) {
      plan.dropped += 1
      continue
    }
    plan.events.push(item.event)
    bytes += item.bytes + 1
  }
}
