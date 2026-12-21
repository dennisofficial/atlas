import type { RemoteStoredEvent } from '../remote/types'
import type {
  RemoteEventStore,
  StoreAppendArgs,
  StoreAppendResult,
  StoreMessageEntry,
  StoreMessageQuery,
  StoreReadArgs,
  StoreReadResult,
  StoreRow,
  StoreSnapshot,
  StoreSnapshotQuery,
} from './port'

type Stream = {
  rows: RemoteStoredEvent[]
  byId: Map<string, number>
  lastSeq: number | undefined
  snapshots: Map<string, StoreSnapshot[]>
  messages: Map<string, StoreMessageEntry[]>
  messageIds: Map<string, Map<string, StoreMessageEntry>>
  examined: number
}

const streamOf = (streams: Map<string, Stream>, streamId: string): Stream => {
  const found = streams.get(streamId)
  if (found !== undefined) return found
  const created: Stream = {
    rows: [],
    byId: new Map(),
    lastSeq: undefined,
    snapshots: new Map(),
    messages: new Map(),
    messageIds: new Map(),
    examined: 0,
  }
  streams.set(streamId, created)
  return created
}

const headOf = (stream: Stream): number => stream.rows.at(-1)?.cursor ?? 0

const firstAfter = (stream: Stream, cursor: number): number => {
  let low = 0
  let high = stream.rows.length
  while (low < high) {
    const middle = (low + high) >>> 1
    stream.examined += 1
    if ((stream.rows[middle]?.cursor ?? 0) <= cursor) low = middle + 1
    else high = middle
  }
  return low
}

const seqOf = (event: { seq?: unknown }): number | undefined =>
  typeof event.seq === 'number' && Number.isSafeInteger(event.seq) ? event.seq : undefined

const uniqueRows = (rows: readonly StoreRow[]): StoreRow[] => {
  const seen = new Set<string>()
  const unique: StoreRow[] = []
  for (const row of rows) {
    if (seen.has(row.id)) continue
    seen.add(row.id)
    unique.push(row)
  }
  return unique
}

const appendTo = (stream: Stream, rows: readonly StoreRow[]): StoreAppendResult => {
  const stored: RemoteStoredEvent[] = []
  let fresh = false
  for (const row of rows) {
    const existing = stream.byId.get(row.id)
    if (existing !== undefined) {
      stored.push({ cursor: existing, event: row.event })
      continue
    }
    const cursor = headOf(stream) + 1
    stream.rows.push({ cursor, event: row.event })
    stream.byId.set(row.id, cursor)
    const seq = seqOf(row.event)
    if (seq !== undefined && (stream.lastSeq === undefined || seq > stream.lastSeq))
      stream.lastSeq = seq
    stored.push({ cursor, event: row.event })
    fresh = true
  }
  return { stored: fresh, duplicate: !fresh, cursor: headOf(stream), rows: stored }
}

const readFrom = (stream: Stream, args: StoreReadArgs): StoreReadResult => {
  const limit = args.limit ?? 1000
  const start = firstAfter(stream, args.after)
  return { rows: stream.rows.slice(start, start + limit), head: headOf(stream) }
}

const snapshotKey = (snapshot: StoreSnapshot): string =>
  `${snapshot.fingerprint}:${String(snapshot.rowCursor)}:${String(snapshot.position)}`

const insertSnapshot = (stream: Stream, snapshot: StoreSnapshot): void => {
  const list = stream.snapshots.get(snapshot.fingerprint) ?? []
  stream.snapshots.set(snapshot.fingerprint, list)
  const key = snapshotKey(snapshot)
  const same = list.findIndex((current) => snapshotKey(current) === key)
  if (same !== -1) {
    list[same] = snapshot
    return
  }
  const at = list.findIndex(
    (current) =>
      current.rowCursor > snapshot.rowCursor ||
      (current.rowCursor === snapshot.rowCursor && current.position > snapshot.position),
  )
  if (at === -1) list.push(snapshot)
  else list.splice(at, 0, snapshot)
}

const newestSnapshot = (args: {
  stream: Stream
  fingerprint: string
  atOrBeforeRow: number
}): StoreSnapshot | undefined => {
  const list = args.stream.snapshots.get(args.fingerprint) ?? []
  let low = 0
  let high = list.length
  while (low < high) {
    const middle = (low + high) >>> 1
    args.stream.examined += 1
    if ((list[middle]?.rowCursor ?? 0) <= args.atOrBeforeRow) low = middle + 1
    else high = middle
  }
  return list[low - 1]
}

const insertMessage = (stream: Stream, entry: StoreMessageEntry): void => {
  const ids = stream.messageIds.get(entry.fingerprint) ?? new Map<string, StoreMessageEntry>()
  stream.messageIds.set(entry.fingerprint, ids)
  const list = stream.messages.get(entry.fingerprint) ?? []
  stream.messages.set(entry.fingerprint, list)
  const previous = ids.get(entry.messageId)
  ids.set(entry.messageId, entry)
  if (previous !== undefined) {
    const same = list.findIndex((current) => current.messageId === entry.messageId)
    if (same !== -1) list[same] = entry
    return
  }
  const at = list.findIndex((current) => current.position > entry.position)
  if (at === -1) list.push(entry)
  else list.splice(at, 0, entry)
}

/**
 * The event store for tests and examples. It keeps every stream in memory and loses it when the
 * process exits.
 */
export const memoryEventStore = (): RemoteEventStore & { examinedRows(): number } => {
  const streams = new Map<string, Stream>()
  return {
    append: async (args: StoreAppendArgs) =>
      appendTo(streamOf(streams, args.streamId), uniqueRows(args.rows)),
    read: async (args) => readFrom(streamOf(streams, args.streamId), args),
    head: async ({ streamId }) => headOf(streamOf(streams, streamId)),
    lastSeq: async ({ streamId }) => streamOf(streams, streamId).lastSeq,
    putSnapshot: async (snapshot) => {
      insertSnapshot(streamOf(streams, snapshot.streamId), structuredClone(snapshot))
    },
    snapshotAt: async (query: StoreSnapshotQuery) => {
      const stream = streamOf(streams, query.streamId)
      const list = stream.snapshots.get(query.fingerprint) ?? []
      const found = list.find(
        (snapshot) =>
          snapshot.rowCursor === query.rowCursor && snapshot.position === query.position,
      )
      return found === undefined ? undefined : structuredClone(found)
    },
    latestSnapshot: async (query) => {
      const found = newestSnapshot({
        stream: streamOf(streams, query.streamId),
        fingerprint: query.fingerprint,
        atOrBeforeRow: query.atOrBeforeRow,
      })
      return found === undefined ? undefined : structuredClone(found)
    },
    putMessage: async (entry) => {
      insertMessage(streamOf(streams, entry.streamId), structuredClone(entry))
    },
    messages: async (query: StoreMessageQuery) => {
      const stream = streamOf(streams, query.streamId)
      const matching = stream.messages.get(query.fingerprint) ?? []
      const at =
        query.before === undefined
          ? matching.length
          : matching.findIndex((entry) => entry.messageId === query.before)
      const page = at === -1 ? [] : matching.slice(0, at)
      return structuredClone(page.slice(Math.max(0, page.length - query.limit)))
    },
    examinedRows: () => {
      let total = 0
      for (const stream of streams.values()) total += stream.examined
      return total
    },
  }
}

/** A store whose reads count how many rows they touched, for tests of the cost model. */
export const countingEventStore = (
  inner: RemoteEventStore,
): RemoteEventStore & { rowsRead(): number; resetRowsRead(): void } => {
  let read = 0
  const examined =
    typeof (inner as { examinedRows?: unknown }).examinedRows === 'function'
      ? (inner as { examinedRows: () => number }).examinedRows
      : undefined
  const counted = {
    ...inner,
    read: async (args: StoreReadArgs) => {
      const before = examined?.() ?? 0
      const page = await inner.read(args)
      read += examined === undefined ? page.rows.length : examined() - before
      return page
    },
    append: (args: StoreAppendArgs) => inner.append(args),
  }
  return Object.assign(counted, { rowsRead: () => read, resetRowsRead: () => (read = 0) })
}

export type { StoreRow }
