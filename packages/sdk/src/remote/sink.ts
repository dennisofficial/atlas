import { type Redact } from '../redact'
import { eventPolicyEgressOf, type EventPolicy } from '../event-policy'
import { agentEventEgressOf } from '../redact-event'
import { truncatedEventOf, type EventTruncationOptions } from '../truncate'
import type { AgentEvent } from '../events'
import type {
  EventSink,
  RemoteAuth,
  RemoteBatch,
  RemoteEvent,
  RemoteFetch,
  SinkStats,
} from './types'

export const FLUSH_BYTES = 32 * 1024

export const MAX_BUFFER_BYTES = 256 * 1024

const DEFAULT_INTERVAL_MS = 500

const DEFAULT_RETRIES = 3

const DEFAULT_RETRY_DELAY_MS = 250

export type HttpEventSinkOptions = RemoteAuth &
  EventTruncationOptions & {
    /** The absolute URL that receives the batches. */
    url: string
    /** One live stream: a thread id or a run id. */
    streamId: string
    /** Rewrite each event before it is queued. Pass the agent's own redactor when the events are raw. */
    redact?: Redact | undefined
    /** Withhold, summarise or keep each sensitive field before the redactor sees the event. */
    policy?: EventPolicy | undefined
    fetch?: RemoteFetch | undefined
    flushBytes?: number | undefined
    maxBufferBytes?: number | undefined
    intervalMs?: number | undefined
    retries?: number | undefined
    retryDelayMs?: number | undefined
    setTimer?: ((callback: () => void, ms: number) => unknown) | undefined
    clearTimer?: ((handle: unknown) => void) | undefined
  }

const bytesOf = (event: RemoteEvent): number =>
  new TextEncoder().encode(JSON.stringify(event)).byteLength

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Post an agent's events to one URL in order. A slow receiver never blocks the run: the buffer is
 * bounded, a batch is retried with backoff and keeps its number, and an overflow is counted.
 */
export const httpEventSink = (options: HttpEventSinkOptions): EventSink => {
  const doFetch = options.fetch ?? fetch
  const flushBytes = options.flushBytes ?? FLUSH_BYTES
  const maxBufferBytes = options.maxBufferBytes ?? MAX_BUFFER_BYTES
  const intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS
  const retries = options.retries ?? DEFAULT_RETRIES
  const retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS
  const setTimer =
    options.setTimer ?? ((callback: () => void, ms: number) => setTimeout(callback, ms))
  const clearTimer = options.clearTimer ?? ((handle: unknown) => clearTimeout(handle as Timer))

  let queue: RemoteEvent[] = []
  let queueBytes = 0
  let seq = 0
  const epoch = crypto.randomUUID()
  const egress = agentEventEgressOf(options.redact)
  const policy = options.policy === undefined ? undefined : eventPolicyEgressOf(options.policy)
  let timer: unknown = null
  let inflight: Promise<void> | null = null
  let closed = false
  const counters: SinkStats = { batches: 0, events: 0, failed: 0, dropped: 0 }

  const clearScheduled = (): void => {
    if (timer === null) return
    clearTimer(timer)
    timer = null
  }

  const headersOf = async (): Promise<Record<string, string>> => {
    const extra = options.headers === undefined ? {} : await options.headers()
    return {
      'content-type': 'application/json',
      ...(options.token === undefined ? {} : { authorization: `Bearer ${options.token}` }),
      ...extra,
    }
  }

  const post = async (batch: RemoteBatch): Promise<boolean> => {
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      try {
        const response = await doFetch(options.url, {
          method: 'POST',
          headers: await headersOf(),
          body: JSON.stringify(batch),
        })
        if (response.ok || response.status === 409) return true
      } catch {}
      if (attempt < retries) await wait(retryDelayMs * 2 ** attempt)
    }
    return false
  }

  const drain = async (): Promise<void> => {
    while (queue.length > 0) {
      clearScheduled()
      const events = queue
      queue = []
      queueBytes = 0
      const batch: RemoteBatch = {
        streamId: options.streamId,
        epoch,
        seq: seq,
        events,
        ...(counters.dropped === 0 ? {} : { dropped: counters.dropped }),
      }
      seq += 1
      const sent = await post(batch)
      if (sent) {
        counters.batches += 1
        counters.events += events.length
      } else counters.failed += 1
    }
  }

  const enqueue = (event: RemoteEvent): void => {
    const bytes = bytesOf(event)
    if (queueBytes + bytes > maxBufferBytes) {
      counters.dropped += 1
      return
    }
    queue.push(event)
    queueBytes += bytes
    if (queueBytes >= flushBytes || event.type === 'turn-end') void flush()
    else schedule()
  }

  const flush = (): Promise<void> => {
    if (inflight !== null) return inflight
    inflight = drain().finally(() => {
      inflight = null
    })
    return inflight
  }

  const schedule = (): void => {
    if (timer !== null || closed) return
    timer = setTimer(() => {
      timer = null
      void flush()
    }, intervalMs)
  }

  const truncatedOf = (event: RemoteEvent): RemoteEvent => truncatedEventOf(event, options)

  const outwardOf = (event: { type: string }): readonly RemoteEvent[] => {
    if (policy === undefined)
      return (egress(event as AgentEvent) as readonly RemoteEvent[]).map(truncatedOf)
    return policy(event)
      .flatMap((outward) => egress(outward as AgentEvent) as readonly RemoteEvent[])
      .map(truncatedOf)
  }

  const push = (event: { type: string }): void => {
    for (const outward of outwardOf(event)) enqueue(outward)
  }

  return {
    push(event) {
      if (closed) return
      push(event)
    },
    async close() {
      const tail = policy === undefined ? [] : policy.flush()
      for (const outward of tail.flatMap((event) => egress(event as AgentEvent)))
        enqueue(truncatedOf(outward as RemoteEvent))
      for (const outward of egress.flush()) enqueue(truncatedOf(outward as RemoteEvent))
      closed = true
      clearScheduled()
      while (inflight !== null || queue.length > 0) {
        if (inflight !== null) await inflight
        else await flush()
      }
    },
    stats() {
      return { ...counters }
    },
  }
}
