import type { SendLane } from '../lanes'
import type { RemoteEventStore } from '../streams/port'
import { appendProjection, type StoreProjectionOptions } from '../vercel/resume-store'
import { authorized, batchOf, bodyOf, isRecord, type HandlerAuth } from './http'
import type { RemoteBatch, RemoteEvent } from './types'

export type AppendResult =
  | 'stored'
  | 'duplicate'
  | 'declined'
  | {
      stored: boolean
      /** `true` when the batch is a verified duplicate of rows the store already has. */
      duplicate?: boolean | undefined
      /** The cursor the store assigned to the last event in the batch, for a reader to resume at. */
      cursor?: number | undefined
    }

type AppendOutcome = {
  stored: boolean
  duplicate?: boolean | undefined
  cursor?: number | undefined
}
export type EventBatchHandlerOptions = HandlerAuth & {
  /**
   * Write one batch. Key the rows on `(streamId, row id)` from `batchRowsOf` so a resent row is a
   * duplicate instead of a second row. Return the cursor the store assigned when a reader resumes.
   */
  append?: (batch: RemoteBatch) => AppendResult | Promise<AppendResult>
  /** A store to append to directly; it also derives the snapshots the resume paths read. */
  store?: RemoteEventStore | undefined
  /** The projection the snapshots are for. Pass the same options the route uses. */
  projection?: StoreProjectionOptions | undefined
}

/** One event of a batch, with the id a store keys it on. */
export type BatchRow = {
  /** The row's stable id: its own when it came from the agent's log, else the batch position. */
  id: string
  event: RemoteEvent
}

/** The row id a batch row keys on, also through an older `{ type: 'event', event: row }` envelope. */
export const rowIdOf = (event: RemoteEvent): string | undefined => {
  if (typeof event.id === 'string') return event.id
  if (event.type !== 'event') return undefined
  const inner = (event as { event?: { id?: unknown } }).event
  return typeof inner?.id === 'string' ? inner.id : undefined
}

/**
 * Expand a batch into rows with a stable id. Key each stored row on `(streamId, id)`: a sink that
 * sends its durable log again after a restart carries the same ids, so nothing is stored twice.
 */
export const batchRowsOf = (batch: RemoteBatch): BatchRow[] =>
  batch.events.map((event, index) => ({
    id: rowIdOf(event) ?? `${batch.epoch ?? ''}:${String(batch.seq)}:${String(index)}`,
    event,
  }))

const LIVE_ONLY: ReadonlySet<string> = new Set([
  'chunk',
  'step-start',
  'step-end',
  'tool-output',
  'turn-end',
  'stream-error',
])

const rowOf = (event: RemoteEvent): RemoteEvent | undefined => {
  if (event.type !== 'event') return LIVE_ONLY.has(event.type) ? undefined : event
  const inner = (event as { event?: unknown }).event
  if (typeof inner !== 'object' || inner === null) return undefined
  const nested = inner as RemoteEvent
  return typeof nested.type === 'string' ? nested : undefined
}

/**
 * The stored rows of a batch: a `{ type: 'event', event }` envelope is unwrapped and a live chunk,
 * step marker, turn end or stream error is dropped. `batchRowsOf` keys every posted event; this
 * answers what a page draws.
 */
export const storedRowsOf = (batch: RemoteBatch): RemoteEvent[] => {
  const rows: RemoteEvent[] = []
  for (const event of batch.events) {
    const row = rowOf(event)
    if (row !== undefined) rows.push(row)
  }
  return rows
}

const outcomeOf = (result: AppendResult): AppendOutcome => {
  if (result === 'stored') return { stored: true }
  if (result === 'duplicate') return { stored: false, duplicate: true }
  if (result === 'declined') return { stored: false, duplicate: false }
  return {
    stored: result.stored,
    duplicate: result.duplicate === true,
    ...(result.cursor === undefined ? {} : { cursor: result.cursor }),
  }
}

/** A fetch handler that stores event batches in your database, for a sandbox that owns the loop. */
export const eventBatchHandler = (options: EventBatchHandlerOptions) => {
  return async (request: Request): Promise<Response> => {
    if (!(await authorized(options, request))) return new Response(null, { status: 401 })
    if (options.store !== undefined && request.method === 'GET') {
      const streamId = new URL(request.url).searchParams.get('stream') ?? ''
      if (streamId === '') return new Response('Expected a stream id.', { status: 400 })
      const cursor = (await options.store.lastSeq?.({ streamId })) ?? 0
      return Response.json({ cursor })
    }
    if (request.method !== 'POST') return new Response(null, { status: 405 })
    const batch = batchOf(await bodyOf(request))
    if (batch === undefined) return new Response(null, { status: 400 })
    if (options.store !== undefined) {
      const result = await appendProjection({
        store: options.store,
        streamId: batch.streamId,
        rows: batchRowsOf(batch),
        options: options.projection ?? {},
      })
      return Response.json({
        stored: result.stored,
        duplicate: result.duplicate,
        cursor: result.cursor,
      })
    }
    if (options.append === undefined)
      return new Response('Expected a store or an append.', { status: 400 })
    const outcome = outcomeOf(await options.append(batch))
    return Response.json(outcome)
  }
}

/** One message that waits for a sandboxed agent, in the lane it arrived on. */
export type InboxMessage = {
  /** The stored message id, which is also the idempotency key the pull enqueues with. */
  id: string
  text: string
  lane?: SendLane | undefined
  /** The sender a bridged message names, such as a Slack user or a GitHub login. */
  from?: string | undefined
}

export type InboxHandlerOptions = HandlerAuth & {
  /** Every message for a stream that no pull has acked yet, oldest first. */
  pending: (streamId: string) => readonly InboxMessage[] | Promise<readonly InboxMessage[]>
  /** Mark messages as delivered. Return how many the store removed. */
  ack: (args: { streamId: string; ids: readonly string[] }) => number | Promise<number>
}

const idsOf = (value: unknown): string[] | undefined => {
  if (!Array.isArray(value)) return undefined
  const ids = value.filter((id): id is string => typeof id === 'string' && id !== '')
  return ids.length === value.length ? ids : undefined
}

/**
 * A fetch handler for a server that keeps the inbox of a sandboxed agent: `GET ?stream=<id>`
 * answers what waits, and `POST { streamId, ids }` acks what the sandbox accepted.
 */
export const inboxHandler = (options: InboxHandlerOptions) => {
  return async (request: Request): Promise<Response> => {
    if (!(await authorized(options, request))) return new Response(null, { status: 401 })
    if (request.method === 'GET') {
      const streamId = new URL(request.url).searchParams.get('stream') ?? ''
      if (streamId === '') return new Response('Expected a stream id.', { status: 400 })
      return Response.json({ messages: await options.pending(streamId) })
    }
    if (request.method !== 'POST') return new Response(null, { status: 405 })
    const value = await bodyOf(request)
    if (!isRecord(value) || typeof value.streamId !== 'string' || value.streamId === '') {
      return new Response('Expected a stream id and ids.', { status: 400 })
    }
    const ids = idsOf(value.ids)
    if (ids === undefined) return new Response('Expected a stream id and ids.', { status: 400 })
    const acked = await options.ack({ streamId: value.streamId, ids })
    return Response.json({ acked })
  }
}
