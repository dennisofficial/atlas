import { rowIdOf } from './server'
import type { RemoteBatch, RemoteEvent } from './types'
export type AcceptResult = 'stored' | 'duplicate'

type Reader = { index: number; lagged: boolean }

type Stream = {
  events: RemoteEvent[]
  base: number
  ids: Set<string>
  idOrder: string[]
  lastRowSeq: number | undefined
  epochs: Map<string, number>
  touched: number
  readers: Set<Reader>
}

type Waiter = { wake: () => void }

export type RemoteEventHubOptions = {
  /** How many events one stream keeps once every reader has read them. Defaults to 1000. */
  maxEventsPerStream?: number | undefined
  /** The most events one stream keeps for a reader that has stopped reading. Defaults to 4x. */
  maxRetainedEvents?: number | undefined
  /** How many streams the hub keeps before it drops the least recently used. Defaults to 100. */
  maxStreams?: number | undefined
}

export type RemoteEventHub = {
  /** Store one batch. A batch whose number is not newer under its epoch is a duplicate, and so is a row whose id the stream already holds. */
  accept(batch: RemoteBatch): AcceptResult
  /** Read the events of one stream, starting after `after` events. It ends when the signal aborts. */
  subscribe(options: {
    streamId: string
    after?: number | undefined
    signal?: AbortSignal | undefined
    /** Read what is stored and stop, instead of waiting for more. */
    once?: boolean | undefined
  }): AsyncIterable<RemoteEvent>
  /** How many events the hub has stored for one stream, oldest dropped included. */
  cursor(streamId: string): number
  /** Forget one stream when its last reader has gone. */
  release(streamId: string): void
  /** Wake every reader and end its stream. */
  close(): void
}

const DEFAULT_MAX_EVENTS = 1000

const RETAINED_FACTOR = 4

const DEFAULT_MAX_STREAMS = 100

const rowSeqOf = (event: RemoteEvent): number | undefined => {
  const seq = (event as { seq?: unknown }).seq
  if (typeof seq === 'number') return seq
  if (event.type !== 'event') return undefined
  const inner = (event as { event?: { seq?: unknown } }).event
  return typeof inner?.seq === 'number' ? inner.seq : undefined
}

const laggedEventOf = (args: { dropped: number }): RemoteEvent => ({
  type: 'stream-error',
  message: 'The reader fell too far behind and missed events.',
  dropped: args.dropped,
})

/** An in-memory meeting point between a remote event sink and its readers. */
export const createEventHub = (options: RemoteEventHubOptions = {}): RemoteEventHub => {
  const maxEvents = options.maxEventsPerStream ?? DEFAULT_MAX_EVENTS
  const maxRetained = Math.max(maxEvents, options.maxRetainedEvents ?? maxEvents * RETAINED_FACTOR)
  const maxStreams = options.maxStreams ?? DEFAULT_MAX_STREAMS
  const rememberedIds = Math.max(maxRetained, maxEvents * RETAINED_FACTOR)
  const streams = new Map<string, Stream>()
  const waiters = new Set<Waiter>()
  let closed = false
  let clock = 0

  const wakeAll = (): void => {
    for (const waiter of waiters) waiter.wake()
  }

  const streamOf = (streamId: string): Stream => {
    const existing = streams.get(streamId)
    if (existing !== undefined) return existing
    if (streams.size >= maxStreams) evictOne(streamId)
    const stream: Stream = {
      events: [],
      base: 0,
      ids: new Set(),
      idOrder: [],
      lastRowSeq: undefined,
      epochs: new Map(),
      touched: clock,
      readers: new Set(),
    }
    streams.set(streamId, stream)
    return stream
  }

  const evictOne = (keep: string): void => {
    const candidate = [...streams.entries()]
      .filter(([streamId, stream]) => streamId !== keep && stream.readers.size === 0)
      .sort((left, right) => left[1].touched - right[1].touched)[0]
    if (candidate !== undefined) streams.delete(candidate[0])
  }

  const slowestReader = (stream: Stream): number => {
    let slowest = Number.POSITIVE_INFINITY
    for (const reader of stream.readers) slowest = Math.min(slowest, reader.index)
    return slowest
  }

  const trim = (stream: Stream): void => {
    const total = stream.base + stream.events.length
    const normalFloor = Math.max(0, total - maxEvents)
    const hardFloor = Math.max(0, total - maxRetained)
    const keepFrom = Math.max(hardFloor, Math.min(normalFloor, slowestReader(stream)))
    const drop = keepFrom - stream.base
    if (drop > 0) {
      stream.events.splice(0, drop)
      stream.base += drop
    }
    for (const reader of stream.readers) if (reader.index < stream.base) reader.lagged = true
  }

  return {
    accept(batch) {
      const stream = streamOf(batch.streamId)
      const epoch = batch.epoch ?? ''
      const last = stream.epochs.get(epoch) ?? -1
      if (batch.seq <= last) return 'duplicate'
      stream.epochs.set(epoch, batch.seq)
      stream.touched = clock += 1
      const fresh: RemoteEvent[] = []
      for (const event of batch.events) {
        const id = rowIdOf(event)
        const seq = rowSeqOf(event)
        if (seq !== undefined && stream.lastRowSeq !== undefined && seq <= stream.lastRowSeq)
          continue
        if (seq !== undefined) stream.lastRowSeq = seq
        if (id === undefined) fresh.push(event)
        else if (!stream.ids.has(id)) {
          stream.ids.add(id)
          stream.idOrder.push(id)
          fresh.push(event)
        }
      }
      while (stream.idOrder.length > rememberedIds) {
        const oldest = stream.idOrder.shift()
        if (oldest !== undefined) stream.ids.delete(oldest)
      }
      stream.events.push(...fresh)
      trim(stream)
      wakeAll()
      return fresh.length === 0 ? 'duplicate' : 'stored'
    },
    async *subscribe(options) {
      const stream = streamOf(options.streamId)
      if (options.once === true) {
        const start = Math.max(options.after ?? 0, stream.base)
        for (let index = start; index < stream.base + stream.events.length; index += 1) {
          const event = stream.events[index - stream.base]
          if (event !== undefined) yield event
        }
        return
      }
      const reader: Reader = { index: Math.max(options.after ?? 0, stream.base), lagged: false }
      stream.readers.add(reader)
      stream.touched = clock += 1
      try {
        for (;;) {
          if (reader.lagged) {
            yield laggedEventOf({ dropped: stream.base - reader.index })
            return
          }
          while (reader.index < stream.base + stream.events.length) {
            const event = stream.events[reader.index - stream.base]
            reader.index += 1
            if (event === undefined) continue
            yield event
            if (reader.lagged) break
          }
          if (closed) return
          if (options.signal?.aborted === true) return
          await new Promise<void>((resolve) => {
            let settled = false
            const settle = (): void => {
              if (settled) return
              settled = true
              waiters.delete(waiter)
              options.signal?.removeEventListener('abort', settle)
              resolve()
            }
            const waiter: Waiter = { wake: settle }
            waiters.add(waiter)
            options.signal?.addEventListener('abort', settle, { once: true })
            if (closed || reader.lagged || options.signal?.aborted === true) settle()
          })
        }
      } finally {
        stream.readers.delete(reader)
        stream.touched = clock += 1
      }
    },
    cursor(streamId) {
      const stream = streams.get(streamId)
      return stream === undefined ? 0 : stream.base + stream.events.length
    },
    release(streamId) {
      const stream = streams.get(streamId)
      if (stream === undefined || stream.readers.size > 0) return
      streams.delete(streamId)
    },
    close() {
      closed = true
      wakeAll()
      streams.clear()
    },
  }
}
