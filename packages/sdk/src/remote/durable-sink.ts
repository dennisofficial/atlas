import { planRowsOf } from './durable-batches'
import { truncatedEventOf } from '../truncate'
import type { DurableEventSinkOptions } from './durable-options'
import { isEndEvent, isLogRow, outwardOf } from './durable-outward'
import { checkpointWriterOf } from './durable-checkpoint'
import { liveQueueOf } from './durable-live'
import { posterOf } from './durable-post'
import { startCursorOf, checkpointOf } from './durable-start'
import { FLUSH_BYTES, MAX_BUFFER_BYTES } from './sink'
import { sleepOf, unrefedTimer } from './timers'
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
const CHECKPOINT_ATTEMPTS = 5

/**
 * Post the agent's durable log to one URL. Every row is read from `agent.history()` and resent
 * until the server accepts it. Live chunks ride along as a best-effort tail.
 */
export const durableEventSink = (options: DurableEventSinkOptions): DurableEventSink => {
  const doFetch = options.fetch ?? fetch
  const batchSize = options.batchSize ?? DEFAULT_BATCH_SIZE
  const maxBufferBytes = options.maxBufferBytes ?? MAX_BUFFER_BYTES
  const intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS
  const retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS
  const maxRetryDelayMs = options.maxRetryDelayMs ?? DEFAULT_MAX_RETRY_DELAY_MS
  const closeTimeoutMs = options.closeTimeoutMs ?? DEFAULT_CLOSE_TIMEOUT_MS
  const setTimer = options.setTimer ?? unrefedTimer
  const clearTimer = options.clearTimer ?? ((handle: unknown) => clearTimeout(handle as Timer))
  const outward = outwardOf({ policy: options.policy, redact: options.redact })
  const checkpointOption = checkpointOf(options)
  const checkpoint = checkpointWriterOf(checkpointOption)

  let cursor = 0
  let pending = 0
  const epoch = crypto.randomUUID()
  let timer: unknown = null
  let inflight: Promise<void> | null = null
  let rerun = false
  let stopping = false
  let closed = false
  let dirty = false
  let release = (): void => {}
  const stopped = new Promise<void>((resolve) => {
    release = resolve
  })
  const sleep = sleepOf({
    setTimer,
    clearTimer,
    stopped,
    wait: options.wait,
  })
  const counters = { batches: 0, events: 0, failed: 0, dropped: 0 }
  let started = false

  const startCursor = (): void | Promise<void> => {
    if (started) return
    started = true
    if (options.startCursor !== undefined) {
      if (options.startCursor > cursor) cursor = options.startCursor
      return
    }
    if (checkpointOption === undefined) return
    return (async () => {
      const resumed = await startCursorOf(options)
      if (resumed !== undefined && resumed > cursor) cursor = resumed
    })()
  }

  const remember = (value: number): void => {
    checkpoint.remember(value)
  }

  const clearScheduled = (): void => {
    if (timer === null) return
    clearTimer(timer)
    timer = null
  }

  const { post, postOnce } = posterOf({
    options,
    doFetch,
    retryDelayMs,
    maxRetryDelayMs,
    wait: sleep.wait,
    stopped: () => closed,
    failed: () => {
      counters.failed += 1
    },
  })

  const queue = liveQueueOf({
    streamId: options.streamId,
    epoch,
    maxBufferBytes,
    truncation: options,
    counters,
    postOnce,
    closed: () => closed,
  })

  const outwardOfRows = (rows: readonly DurableLogRow[]): RemoteEvent[] =>
    rows.flatMap((row) => outward.ofRow(row))

  const rowsAfter = async (): Promise<readonly DurableLogRow[]> => {
    const resumed = startCursor()
    if (resumed !== undefined) await resumed
    const rows = await options.agent.history({ after: cursor })
    const remaining = rows.filter((row) => row.seq > cursor)
    pending = remaining.length
    return remaining.sort((left, right) => left.seq - right.seq).slice(0, batchSize)
  }

  const tailPending = async (): Promise<void> => {
    const resumed = startCursor()
    if (resumed !== undefined) await resumed
    const rows = await options.agent.history({ after: cursor })
    pending = rows.filter((row) => row.seq > cursor).length
  }

  const sendDurable = async (): Promise<'sent' | 'empty' | 'failed' | 'blocked'> => {
    const rows = await rowsAfter()
    if (rows.length === 0) {
      pending = 0
      return 'empty'
    }
    if (queue.waiting() || outward.egress.holding()) {
      pending = rows.length
      return 'blocked'
    }
    const plan = planRowsOf({
      rows,
      cursor,
      streamId: options.streamId,
      epoch,
      seq: queue.seq(),
      convert: (rows) => outwardOfRows(rows).map((event) => truncatedEventOf(event, options)),
    })
    const events = plan.events
    if (events.length === 0) {
      cursor = plan.lastSeq
      remember(cursor)
      return 'sent'
    }
    const batch: RemoteBatch = { streamId: options.streamId, epoch, seq: queue.seq(), events }
    queue.next()
    if (!(await post(batch))) return 'failed'
    cursor = plan.lastSeq
    remember(cursor)
    counters.batches += 1
    counters.events += events.length
    counters.dropped += plan.dropped
    return 'sent'
  }

  const waitsForLive = (outcome: 'sent' | 'empty' | 'failed' | 'blocked'): boolean =>
    outcome !== 'sent' && !(outcome === 'blocked' && queue.waiting())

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
        const end = queue.endAt()
        if (end === -1) {
          if (queue.size() > 0) {
            await queue.post(queue.take())
            continue
          }
          const outcome = await sendDurable()
          if (waitsForLive(outcome) && !pendingPush()) return
          continue
        }
        if (end > 0) {
          await queue.post(queue.take(end))
          continue
        }
        const rows = await rowsAfter()
        if (rows.length > 0) {
          const outcome = await sendDurable()
          if (waitsForLive(outcome) && !pendingPush()) return
          continue
        }
        await queue.post(queue.take())
      }
    } finally {
      if (!stopping && !closed) schedule()
    }
  }

  const flush = (): Promise<void> => {
    if (inflight !== null) return inflight
    inflight = drain()
      .then(() => checkpoint.write())
      .finally(() => {
        inflight = null
        if (rerun && !stopping && !closed) {
          rerun = false
          schedule()
        }
      })
    return inflight
  }

  const settle = async (): Promise<void> => {
    try {
      await flush()
    } catch (error) {
      if (checkpoint.pending() === undefined) throw error
    }
    for (let attempt = 0; attempt < CHECKPOINT_ATTEMPTS; attempt += 1) {
      if (closed || checkpoint.pending() === undefined) return
      try {
        await checkpoint.write()
      } catch {
        await sleep.wait(retryDelayMs)
      }
    }
  }

  const schedule = (): void => {
    if (intervalMs <= 0 || timer !== null || stopping || closed) return
    timer = setTimer(() => {
      timer = null
      if (inflight !== null) {
        rerun = true
        return
      }
      void flush().catch(() => undefined)
    }, intervalMs)
  }

  const sink: DurableEventSink = {
    push(event) {
      if (stopping) return
      if (isLogRow(event)) {
        dirty = true
        void flush().catch(() => undefined)
        return
      }
      for (const item of outward.ofLive(event)) queue.enqueue(item)
      dirty = true
      if (isEndEvent(event) || queue.bytes() >= FLUSH_BYTES) void flush().catch(() => undefined)
      else schedule()
    },
    flush,
    async close(args = {}) {
      if (stopping) return
      stopping = true
      clearScheduled()
      for (const event of outward.egress.flush()) queue.enqueue(event as RemoteEvent)
      sleep.cancel()
      const timeoutMs = args.timeoutMs ?? closeTimeoutMs
      if (timeoutMs > 0) {
        let handle: ReturnType<typeof setTimeout> | undefined
        const deadline = new Promise<void>((resolve) => {
          handle = setTimeout(resolve, timeoutMs)
        })
        await Promise.race([settle(), deadline])
        if (handle !== undefined) clearTimeout(handle)
      }
      closed = true
      release()
      await tailPending()
      const failure = checkpoint.failure()
      if (checkpoint.pending() !== undefined && failure !== undefined) throw failure
    },
    stats() {
      return { ...counters, cursor, pending } satisfies DurableSinkStats
    },
  }

  schedule()
  void flush().catch(() => undefined)
  return sink
}
