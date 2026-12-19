import type { RemoteBatch, RemoteEvent } from './types'

export type AcceptResult = 'stored' | 'duplicate'

type Stream = {
  events: RemoteEvent[]
  seq: number
}

type Waiter = { wake: () => void }

export type RemoteEventHub = {
  /** Store one batch. A batch whose number is not newer is a duplicate and stores nothing. */
  accept(batch: RemoteBatch): AcceptResult
  /** Read the events of one stream, starting after `after` events. It ends when the signal aborts. */
  subscribe(options: {
    streamId: string
    after?: number | undefined
    signal?: AbortSignal | undefined
    /** Read what is stored and stop, instead of waiting for more. */
    once?: boolean | undefined
  }): AsyncIterable<RemoteEvent>
  /** How many events the hub holds for one stream. */
  cursor(streamId: string): number
  /** Wake every reader and end its stream. */
  close(): void
}

const streamOf = (streams: Map<string, Stream>, streamId: string): Stream => {
  const existing = streams.get(streamId)
  if (existing !== undefined) return existing
  const stream: Stream = { events: [], seq: -1 }
  streams.set(streamId, stream)
  return stream
}

/** An in-memory meeting point between a remote event sink and its readers. */
export const createEventHub = (): RemoteEventHub => {
  const streams = new Map<string, Stream>()
  const waiters = new Set<Waiter>()
  let closed = false

  const wakeAll = (): void => {
    for (const waiter of waiters) waiter.wake()
  }

  return {
    accept(batch) {
      const stream = streamOf(streams, batch.streamId)
      if (batch.seq <= stream.seq) return 'duplicate'
      stream.seq = batch.seq
      stream.events.push(...batch.events)
      wakeAll()
      return 'stored'
    },
    async *subscribe(options) {
      const stream = streamOf(streams, options.streamId)
      let index = options.after ?? 0
      for (;;) {
        while (index < stream.events.length) {
          const event = stream.events[index]
          index += 1
          if (event === undefined) continue
          yield event
        }
        if (options.once === true || closed) return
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
    },
    cursor(streamId) {
      return streams.get(streamId)?.events.length ?? 0
    },
    close() {
      closed = true
      wakeAll()
    },
  }
}
