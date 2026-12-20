import { eventPolicyEgressOf } from '../event-policy'
import type { AgentEvent } from '../events'
import { agentEventEgressOf, type AgentEventEgress } from '../redact-event'
import { bytesOf, liveBatchesOf, planRowsOf } from './durable-batches'
import type { DurableEventSinkOptions } from './durable-options'
import { FLUSH_BYTES, MAX_BUFFER_BYTES } from './sink'
import type {
  DurableEventSink,
  DurableLogRow,
  DurableSinkStats,
  RemoteBatch,
  RemoteEvent,
} from './types'

export type { DurableEventSinkOptions } from './durable-options'

const DEFAULT_BATCH_SIZE = 200
const DEFAULT_INTERVAL_MS = 250
const DEFAULT_RETRY_DELAY_MS = 250
const DEFAULT_MAX_RETRY_DELAY_MS = 15_000
const DEFAULT_CLOSE_TIMEOUT_MS = 5_000

const isLogRow = (event: { type: string }): boolean =>
  event.type === 'event' || ('seq' in event && typeof (event as { seq?: unknown }).seq === 'number')

const isEndEvent = (event: { type: string }): boolean =>
  event.type === 'turn-end' || event.type === 'step-end'

/**
 * Post the agent's durable log to one URL. Every row is read from `agent.history()` by `seq` and
 * resent after a crash or an outage until the server accepts it; the server drops a row it already
 * has. Live chunks ride along as a best-effort tail and never carry or reorder a log row.
 */
export const durableEventSink = (options: DurableEventSinkOptions): DurableEventSink => {
  const doFetch = options.fetch ?? fetch
  const batchSize = options.batchSize ?? DEFAULT_BATCH_SIZE
  const maxBufferBytes = options.maxBufferBytes ?? MAX_BUFFER_BYTES
  const intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS
  const retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS
  const maxRetryDelayMs = options.maxRetryDelayMs ?? DEFAULT_MAX_RETRY_DELAY_MS
  const closeTimeoutMs = options.closeTimeoutMs ?? DEFAULT_CLOSE_TIMEOUT_MS
  const setTimer =
    options.setTimer ?? ((callback: () => void, ms: number) => setTimeout(callback, ms))
  const clearTimer = options.clearTimer ?? ((handle: unknown) => clearTimeout(handle as Timer))
  const egress: AgentEventEgress = agentEventEgressOf(options.redact)
  const policy = options.policy === undefined ? undefined : eventPolicyEgressOf(options.policy)

  const queue: RemoteEvent[] = []
  let queueBytes = 0
  let cursor = 0
  let pending = 0
  let seq = 0
  const epoch = crypto.randomUUID()
  let timer: unknown = null
  let inflight: Promise<void> | null = null
  let stopping = false
  let closed = false
  let dirty = false
  let release = (): void => {}
  const stopped = new Promise<void>((resolve) => {
    release = resolve
  })
  const counters = { batches: 0, events: 0, failed: 0, dropped: 0 }

  const clearScheduled = (): void => {
    if (timer === null) return
    clearTimer(timer)
    timer = null
  }

  const pause = async (ms: number): Promise<void> => {
    const sleep =
      options.wait === undefined
        ? new Promise<void>((resolve) => setTimeout(resolve, ms))
        : options.wait(ms)
    await Promise.race([sleep, stopped])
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
    for (let attempt = 0; ; attempt += 1) {
      if (closed) return false
      try {
        const response = await doFetch(options.url, {
          method: 'POST',
          headers: await headersOf(),
          body: JSON.stringify(batch),
        })
        if (response.ok) return true
      } catch {}
      counters.failed += 1
      await pause(Math.min(retryDelayMs * 2 ** attempt, maxRetryDelayMs))
    }
  }

  const postOnce = async (batch: RemoteBatch): Promise<boolean> => {
    if (closed) return false
    try {
      const response = await doFetch(options.url, {
        method: 'POST',
        headers: await headersOf(),
        body: JSON.stringify(batch),
      })
      return response.ok
    } catch {
      return false
    }
  }

  const outwardOfRows = (rows: readonly DurableLogRow[]): RemoteEvent[] =>
    rows.flatMap((row) =>
      (policy === undefined ? [row] : policy(row)).flatMap(
        (outward) => egress(outward as AgentEvent) as readonly RemoteEvent[],
      ),
    )

  const outwardOfLive = (event: RemoteEvent): readonly RemoteEvent[] =>
    (policy === undefined ? [event] : policy(event)).flatMap(
      (outward) => egress(outward as AgentEvent) as readonly RemoteEvent[],
    )

  const rowsAfter = async (): Promise<readonly DurableLogRow[]> => {
    const rows = await options.agent.history()
    return rows
      .filter((row) => row.seq > cursor)
      .sort((left, right) => left.seq - right.seq)
      .slice(0, batchSize)
  }

  const tailPending = async (): Promise<void> => {
    const rows = await options.agent.history()
    pending = rows.filter((row) => row.seq > cursor).length
  }

  const takeQueued = (count = queue.length): RemoteEvent[] => {
    const events = queue.splice(0, count)
    for (const event of events) queueBytes -= bytesOf(event)
    if (queue.length === 0) queueBytes = 0
    return events
  }

  const enqueue = (event: RemoteEvent): void => {
    const bytes = bytesOf(event)
    if (queueBytes + bytes > maxBufferBytes) {
      counters.dropped += 1
      return
    }
    queue.push(event)
    queueBytes += bytes
  }

  const batchesOf = (events: readonly RemoteEvent[]): RemoteEvent[][] =>
    liveBatchesOf({ events, streamId: options.streamId, epoch, firstSeq: seq })

  const postLive = async (events: readonly RemoteEvent[]): Promise<void> => {
    for (const eventsOfBatch of batchesOf(events)) {
      if (closed) return
      const batch: RemoteBatch = { streamId: options.streamId, epoch, seq, events: eventsOfBatch }
      seq += 1
      if (await postOnce(batch)) {
        counters.batches += 1
        counters.events += eventsOfBatch.length
      } else {
        counters.dropped += eventsOfBatch.length
      }
    }
  }

  const sendDurable = async (): Promise<'sent' | 'empty' | 'failed'> => {
    const rows = await rowsAfter()
    if (rows.length === 0) {
      pending = 0
      return 'empty'
    }
    const plan = planRowsOf({
      rows,
      cursor,
      streamId: options.streamId,
      epoch,
      seq,
      convert: outwardOfRows,
    })
    const events = plan.events
    if (events.length === 0) {
      cursor = plan.lastSeq
      return 'sent'
    }
    const batch: RemoteBatch = { streamId: options.streamId, epoch, seq, events }
    seq += 1
    if (!(await post(batch))) return 'failed'
    cursor = plan.lastSeq
    counters.batches += 1
    counters.events += events.length
    counters.dropped += plan.dropped
    return 'sent'
  }

  const drain = async (): Promise<void> => {
    const pendingPush = (): boolean => {
      if (!dirty) return false
      dirty = false
      return true
    }
    try {
      for (;;) {
        if (closed) return
        clearScheduled()
        dirty = false
        const end = queue.findIndex(isEndEvent)
        if (end === -1) {
          if (queue.length > 0) {
            await postLive(takeQueued())
            continue
          }
          const outcome = await sendDurable()
          if (outcome !== 'sent' && !pendingPush()) return
          continue
        }
        if (end > 0) {
          await postLive(takeQueued(end))
          continue
        }
        const rows = await rowsAfter()
        if (rows.length > 0) {
          const outcome = await sendDurable()
          if (outcome === 'failed' && !pendingPush()) return
          continue
        }
        await postLive(takeQueued())
      }
    } finally {
      if (!stopping && !closed) schedule()
    }
  }

  const flush = (): Promise<void> => {
    if (inflight !== null) return inflight
    inflight = drain().finally(() => {
      inflight = null
    })
    return inflight
  }

  const schedule = (): void => {
    if (intervalMs <= 0 || timer !== null || stopping || closed) return
    timer = setTimer(() => {
      timer = null
      void flush()
    }, intervalMs)
  }

  const sink: DurableEventSink = {
    push(event) {
      if (stopping) return
      if (isLogRow(event)) {
        dirty = true
        void flush()
        return
      }
      for (const outward of outwardOfLive(event)) enqueue(outward)
      dirty = true
      if (isEndEvent(event) || queueBytes >= FLUSH_BYTES) void flush()
      else schedule()
    },
    flush,
    async close(args = {}) {
      if (stopping) return
      stopping = true
      clearScheduled()
      for (const outward of egress.flush()) enqueue(outward as RemoteEvent)
      const timeoutMs = args.timeoutMs ?? closeTimeoutMs
      if (timeoutMs > 0) {
        let handle: ReturnType<typeof setTimeout> | undefined
        const deadline = new Promise<void>((resolve) => {
          handle = setTimeout(resolve, timeoutMs)
        })
        await Promise.race([flush(), deadline])
        if (handle !== undefined) clearTimeout(handle)
      }
      closed = true
      release()
      await tailPending()
    },
    stats() {
      return { ...counters, cursor, pending } satisfies DurableSinkStats
    },
  }

  schedule()
  void flush()
  return sink
}
