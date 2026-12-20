import { eventPolicyEgressOf, type EventPolicy } from '../event-policy'
import type { AgentEvent } from '../events'
import type { Redact } from '../redact'
import { agentEventEgressOf } from '../redact-event'
import { MAX_BUFFER_BYTES } from './sink'
import type {
  DurableEventSink,
  DurableLogRow,
  DurableSinkStats,
  RemoteAuth,
  RemoteBatch,
  RemoteEvent,
  RemoteFetch,
} from './types'

const DEFAULT_BATCH_SIZE = 200

const DEFAULT_INTERVAL_MS = 250

const DEFAULT_RETRY_DELAY_MS = 250

const DEFAULT_MAX_RETRY_DELAY_MS = 15_000

const DEFAULT_CLOSE_TIMEOUT_MS = 5_000

export type DurableEventSinkOptions = RemoteAuth & {
  /** The absolute URL that receives the batches. */
  url: string
  /** One live stream: a thread id or a run id. */
  streamId: string
  /** The agent whose durable log is the record. Its `history()` rows are what the server must keep. */
  agent: { history(): Promise<readonly DurableLogRow[]> }
  /** Withhold, summarise or keep each sensitive field. It applies to a resent row too. */
  policy?: EventPolicy | undefined
  /** Rewrite each row before it is queued. */
  redact?: Redact | undefined
  fetch?: RemoteFetch | undefined
  /** Rows per POST. Defaults to 200. */
  batchSize?: number | undefined
  /** How many bytes of live tail to hold before dropping it. Defaults to 256 KB. */
  maxBufferBytes?: number | undefined
  /** How often to read the log on its own. `0` reads it only on `push`, `flush` and `close`. */
  intervalMs?: number | undefined
  retryDelayMs?: number | undefined
  maxRetryDelayMs?: number | undefined
  /** How long `close()` keeps retrying by default. Defaults to 5 seconds. */
  closeTimeoutMs?: number | undefined
  setTimer?: ((callback: () => void, ms: number) => unknown) | undefined
  clearTimer?: ((handle: unknown) => void) | undefined
  /** Replace the backoff sleep, so a test runs without waiting. */
  wait?: ((ms: number) => Promise<void>) | undefined
}

type RowLike = { type: string; seq?: number | undefined; id?: string | undefined }

const isLogRow = (event: { type: string }): boolean =>
  event.type === 'event' || ('seq' in event && typeof (event as { seq?: unknown }).seq === 'number')

const innerRowOf = (event: RemoteEvent): RowLike => {
  if (event.type !== 'event') return event
  const inner = 'event' in event ? (event as { event?: unknown }).event : undefined
  if (typeof inner !== 'object' || inner === null || !('type' in inner)) return event
  return inner as RowLike
}

const seqOf = (row: { seq?: number | undefined }): number | undefined =>
  typeof row.seq === 'number' ? row.seq : undefined

const bytesOf = (event: RemoteEvent): number =>
  new TextEncoder().encode(JSON.stringify(event)).byteLength

/**
 * Post the agent's durable log to one URL. A row is resent after a crash or an outage until the
 * server accepts it, and the reason it can be resent is the row id: the server drops a row it
 * already has. Live chunks ride along as a best-effort tail; the log is the record.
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
  const egress = agentEventEgressOf(options.redact)
  const policy = options.policy === undefined ? undefined : eventPolicyEgressOf(options.policy)

  const queue: RemoteEvent[] = []
  const queuedRowIds = new Set<string>()
  let queueBytes = 0
  let cursor = 0
  let pending = 0
  let seq = 0
  const epoch = crypto.randomUUID()
  let timer: unknown = null
  let inflight: Promise<void> | null = null
  let stopping = false
  let closed = false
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
        if (response.ok || response.status === 409) return true
      } catch {}
      counters.failed += 1
      await pause(Math.min(retryDelayMs * 2 ** attempt, maxRetryDelayMs))
    }
  }

  const rowsAfter = async (): Promise<readonly DurableLogRow[]> => {
    const rows = await options.agent.history()
    const after = rows.filter((row) => row.seq > cursor)
    const taken = after.slice(0, batchSize)
    pending = after.length - taken.length
    return taken
  }

  const eventsOfRows = (rows: readonly RowLike[]): RemoteEvent[] =>
    rows.flatMap((row) =>
      (policy === undefined ? [row] : policy(row)).flatMap(
        (outward) => egress(outward as AgentEvent) as readonly RemoteEvent[],
      ),
    )

  const takeQueued = (): RemoteEvent[] => {
    const events = queue.splice(0)
    queuedRowIds.clear()
    queueBytes = 0
    return events
  }

  const advanceTo = (seqs: readonly number[]): void => {
    const sorted = [...seqs].sort((left, right) => left - right)
    for (const seq of sorted) if (seq === cursor + 1) cursor = seq
  }

  const drain = async (): Promise<void> => {
    for (;;) {
      if (closed) return
      clearScheduled()
      const live = takeQueued()
      const queued = new Set(
        live.flatMap((event) => {
          const seq = seqOf(innerRowOf(event))
          return seq === undefined ? [] : [seq]
        }),
      )
      const rows = (await rowsAfter()).filter((row) => !queued.has(row.seq))
      const events = [...eventsOfRows(rows), ...live]
      if (events.length === 0) {
        if (rows.length === 0) return
        const before = cursor
        advanceTo(rows.map((row) => row.seq))
        if (cursor === before) cursor = rows.at(-1)?.seq ?? cursor
        continue
      }
      const batch: RemoteBatch = { streamId: options.streamId, epoch, seq, events }
      seq += 1
      if (!(await post(batch))) {
        if (!closed) {
          const forwarded = live.filter((event) => seqOf(innerRowOf(event)) !== undefined)
          counters.dropped += live.length - forwarded.length
          pending += rows.length + forwarded.length
        }
        return
      }
      counters.batches += 1
      counters.events += events.length
      advanceTo([
        ...rows.map((row) => row.seq),
        ...events.flatMap((event) => {
          const seq = seqOf(innerRowOf(event))
          return seq === undefined ? [] : [seq]
        }),
      ])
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
    if (intervalMs <= 0 || timer !== null || stopping) return
    timer = setTimer(() => {
      timer = null
      void flush()
    }, intervalMs)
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

  const tailPending = async (): Promise<void> => {
    const rows = await options.agent.history()
    pending = rows.filter((row) => row.seq > cursor).length
  }

  return {
    push(event) {
      if (stopping) return
      if (isLogRow(event)) {
        const row = innerRowOf(event)
        const forward = row.id === undefined || !queuedRowIds.has(row.id)
        if (seqOf(row) !== undefined && forward) {
          if (row.id !== undefined) queuedRowIds.add(row.id)
          for (const outward of eventsOfRows([row])) enqueue(outward)
        }
        schedule()
        return
      }
      for (const outward of egress(event as AgentEvent)) enqueue(outward)
      if (event.type === 'turn-end' || event.type === 'step-end') {
        void flush()
        return
      }
      schedule()
    },
    flush,
    async close(args = {}) {
      if (stopping) return
      stopping = true
      clearScheduled()
      for (const outward of egress.flush()) enqueue(outward)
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
}
