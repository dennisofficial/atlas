import type { RemoteBatch, RemoteEvent } from './types'

export type AcceptResult = 'stored' | 'duplicate'

type Stream = {
  events: RemoteEvent[]
  base: number
  epochs: Map<string, number>
  touched: number
  readers: number
}

type Waiter = { wake: () => void }

export type RemoteEventHubOptions = {
  /** How many events one stream keeps before it drops the oldest. Defaults to 1000. */
  maxEventsPerStream?: number | undefined
  /** How many streams the hub keeps before it drops the least recently used. Defaults to 100. */
  maxStreams?: number | undefined
}

export type RemoteEventHub = {
  /** Store one batch. A batch whose number is not newer under its epoch is a duplicate. */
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

const DEFAULT_MAX_STREAMS = 100

/** An in-memory meeting point between a remote event sink and its readers. */
export const createEventHub = (options: RemoteEventHubOptions = {}): RemoteEventHub => {
  const maxEvents = options.maxEventsPerStream ?? DEFAULT_MAX_EVENTS
  const maxStreams = options.maxStreams ?? DEFAULT_MAX_STREAMS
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
    const stream: Stream = { events: [], base: 0, epochs: new Map(), touched: clock, readers: 0 }
    streams.set(streamId, stream)
    return stream
  }

  const evictOne = (keep: string): void => {
    const candidate = [...streams.entries()]
      .filter(([streamId, stream]) => streamId !== keep && stream.readers === 0)
      .sort((left, right) => left[1].touched - right[1].touched)[0]
    if (candidate !== undefined) streams.delete(candidate[0])
  }

  const trim = (stream: Stream): void => {
    const extra = stream.events.length - maxEvents
    if (extra <= 0) return
    stream.events.splice(0, extra)
    stream.base += extra
  }

  return {
    accept(batch) {
      const stream = streamOf(batch.streamId)
      const epoch = batch.epoch ?? ''
      const last = stream.epochs.get(epoch) ?? -1
      if (batch.seq <= last) return 'duplicate'
      stream.epochs.set(epoch, batch.seq)
      stream.touched = clock += 1
      stream.events.push(...batch.events)
      trim(stream)
      wakeAll()
      return 'stored'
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
      stream.readers += 1
      stream.touched = clock += 1
      let index = Math.max(options.after ?? 0, stream.base)
      try {
        for (;;) {
          while (index < stream.base + stream.events.length) {
            const event = stream.events[index - stream.base]
            index += 1
            if (event === undefined) continue
            yield event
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
            if (closed || options.signal?.aborted === true) settle()
          })
        }
      } finally {
        stream.readers -= 1
        stream.touched = clock += 1
      }
    },
    cursor(streamId) {
      const stream = streams.get(streamId)
      return stream === undefined ? 0 : stream.base + stream.events.length
    },
    release(streamId) {
      const stream = streams.get(streamId)
      if (stream === undefined || stream.readers > 0) return
      streams.delete(streamId)
    },
    close() {
      closed = true
      wakeAll()
      streams.clear()
    },
  }
}
