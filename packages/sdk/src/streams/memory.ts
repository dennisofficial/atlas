import type { RemoteStoredEvent } from '../remote/types'
import type {
  RemoteEventStore,
  StoreAppendArgs,
  StoreAppendResult,
  StoreCoverage,
  StoreLatestSnapshotQuery,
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
  snapshots: Map<string, StoreSnapshot[]>
  messages: Map<string, StoreMessageEntry[]>
  messageIds: Map<string, Map<string, StoreMessageEntry>>
  coverage: Map<string, number>
  examined: number
}

const streamOf = (streams: Map<string, Stream>, streamId: string): Stream => {
  const found = streams.get(streamId)
  if (found !== undefined) return found
  const created: Stream = {
    rows: [],
    byId: new Map(),
    snapshots: new Map(),
    messages: new Map(),
    messageIds: new Map(),
    coverage: new Map(),
    examined: 0,
  }
  streams.set(streamId, created)
  return created
}

const headOf = (stream: Stream): number => stream.rows.at(-1)?.cursor ?? 0

const firstAtLeast = <T>(args: {
  list: readonly T[]
  key: number
  keyOf: (item: T) => number
  examined: () => void
}): number => {
  let low = 0
  let high = args.list.length
  while (low < high) {
    const middle = (low + high) >>> 1
    args.examined()
    const item = args.list[middle]
    if (item !== undefined && args.keyOf(item) < args.key) low = middle + 1
    else high = middle
  }
  return low
}

const firstAfter = (stream: Stream, cursor: number): number =>
  firstAtLeast({
    list: stream.rows,
    key: cursor + 1,
    keyOf: (row) => row.cursor,
    examined: () => {
      stream.examined += 1
    },
  })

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
    stored.push({ cursor, event: row.event })
    fresh = true
  }
  return { stored: fresh, duplicate: !fresh, cursor: headOf(stream), rows: stored }
}

const readFrom = (stream: Stream, args: StoreReadArgs): StoreReadResult => {
  const limit = args.limit ?? 1000
  const start = firstAfter(stream, args.after)
  const rows = stream.rows.slice(start, start + limit)
  stream.examined += rows.length
  return { rows, head: headOf(stream) }
}

const insertSnapshot = (stream: Stream, snapshot: StoreSnapshot): void => {
  const list = stream.snapshots.get(snapshot.fingerprint) ?? []
  stream.snapshots.set(snapshot.fingerprint, list)
  const at = firstAtLeast({
    list,
    key: snapshot.rowCursor,
    keyOf: (item) => item.rowCursor,
    examined: () => {
      stream.examined += 1
    },
  })
  let index = at
  while (index < list.length) {
    const current = list[index]
    if (current === undefined || current.rowCursor !== snapshot.rowCursor) break
    stream.examined += 1
    if (current.position === snapshot.position) {
      list[index] = snapshot
      return
    }
    if (current.position > snapshot.position) {
      list.splice(index, 0, snapshot)
      return
    }
    index += 1
  }
  list.splice(index, 0, snapshot)
}

const newestSnapshot = (args: {
  stream: Stream
  fingerprint: string
  atOrBeforeRow: number
}): StoreSnapshot | undefined => {
  const list = args.stream.snapshots.get(args.fingerprint) ?? []
  const at = firstAtLeast({
    list,
    key: args.atOrBeforeRow + 1,
    keyOf: (item) => item.rowCursor,
    examined: () => {
      args.stream.examined += 1
    },
  })
  return list[at - 1]
}

const snapshotAt = (args: {
  stream: Stream
  query: StoreSnapshotQuery
}): StoreSnapshot | undefined => {
  const list = args.stream.snapshots.get(args.query.fingerprint) ?? []
  const at = firstAtLeast({
    list,
    key: args.query.rowCursor,
    keyOf: (item) => item.rowCursor,
    examined: () => {
      args.stream.examined += 1
    },
  })
  for (let index = at; index < list.length; index += 1) {
    const current = list[index]
    if (current === undefined || current.rowCursor !== args.query.rowCursor) return undefined
    args.stream.examined += 1
    if (current.position === args.query.position) return current
  }
  return undefined
}

const insertMessage = (stream: Stream, entry: StoreMessageEntry): void => {
  const ids = stream.messageIds.get(entry.fingerprint) ?? new Map<string, StoreMessageEntry>()
  stream.messageIds.set(entry.fingerprint, ids)
  const list = stream.messages.get(entry.fingerprint) ?? []
  stream.messages.set(entry.fingerprint, list)
  const previous = ids.get(entry.messageId)
  ids.set(entry.messageId, entry)
  const at = firstAtLeast({
    list,
    key: entry.position,
    keyOf: (item) => item.position,
    examined: () => {
      stream.examined += 1
    },
  })
  if (previous !== undefined && list[at]?.position === previous.position) list[at] = entry
  else if (list[at]?.position === entry.position) list[at] = entry
  else list.splice(at, 0, entry)
}

const messagesOf = (args: { stream: Stream; query: StoreMessageQuery }): StoreMessageEntry[] => {
  const list = args.stream.messages.get(args.query.fingerprint) ?? []
  const before =
    args.query.before === undefined
      ? undefined
      : args.stream.messageIds.get(args.query.fingerprint)?.get(args.query.before)
  if (args.query.before !== undefined && before === undefined) return []
  const end =
    before === undefined
      ? list.length
      : firstAtLeast({
          list,
          key: before.position,
          keyOf: (item) => item.position,
          examined: () => {
            args.stream.examined += 1
          },
        })
  const start = Math.max(0, end - args.query.limit)
  args.stream.examined += end - start
  return list.slice(start, end)
}

/**
 * The event store for tests and examples. It keeps every stream in memory and loses it when the
 * process exits.
 */
export const memoryEventStore = (): RemoteEventStore & { examinedRows(): number } => {
  const streams = new Map<string, Stream>()
  return {
    append: async (args: StoreAppendArgs) => appendTo(streamOf(streams, args.streamId), args.rows),
    read: async (args) => readFrom(streamOf(streams, args.streamId), args),
    head: async ({ streamId }) => headOf(streamOf(streams, streamId)),
    putSnapshot: async (snapshot) => {
      insertSnapshot(streamOf(streams, snapshot.streamId), structuredClone(snapshot))
    },
    snapshotAt: async (query) => {
      const found = snapshotAt({ stream: streamOf(streams, query.streamId), query })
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
    messages: async (query) =>
      structuredClone(messagesOf({ stream: streamOf(streams, query.streamId), query })),
    putCoverage: async (coverage) => {
      const stream = streamOf(streams, coverage.streamId)
      const held = stream.coverage.get(coverage.fingerprint)
      if (held === undefined || coverage.rowCursor > held)
        stream.coverage.set(coverage.fingerprint, coverage.rowCursor)
    },
    coverage: async ({ streamId, fingerprint }) =>
      streamOf(streams, streamId).coverage.get(fingerprint),
    examinedRows: () => {
      let total = 0
      for (const stream of streams.values()) total += stream.examined
      return total
    },
  }
}

/** A store whose operations count how many rows and index entries they touched, for the cost model. */
export const countingEventStore = (
  inner: RemoteEventStore,
): RemoteEventStore & { rowsRead(): number; resetRowsRead(): void } => {
  let read = 0
  const examined =
    typeof (inner as { examinedRows?: unknown }).examinedRows === 'function'
      ? (inner as unknown as { examinedRows: () => number }).examinedRows
      : undefined
  const measure = async <T>(fn: () => Promise<T>, fallback: () => number): Promise<T> => {
    const before = examined?.() ?? 0
    const value = await fn()
    read += examined === undefined ? fallback() : examined() - before
    return value
  }
  const counted: RemoteEventStore = {
    ...inner,
    append: (args) => inner.append(args),
    read: (args) =>
      measure(
        () => inner.read(args),
        () => args.limit ?? 1000,
      ),
    ...(inner.head === undefined
      ? {}
      : { head: (args: { streamId: string }) => inner.head!(args) }),
    ...(inner.putSnapshot === undefined
      ? {}
      : { putSnapshot: (snapshot: StoreSnapshot) => inner.putSnapshot!(snapshot) }),
    ...(inner.snapshotAt === undefined
      ? {}
      : {
          snapshotAt: (query: StoreSnapshotQuery) =>
            measure(
              () => inner.snapshotAt!(query),
              () => 1,
            ),
        }),
    ...(inner.latestSnapshot === undefined
      ? {}
      : {
          latestSnapshot: (query: StoreLatestSnapshotQuery) =>
            measure(
              () => inner.latestSnapshot!(query),
              () => 1,
            ),
        }),
    ...(inner.putMessage === undefined
      ? {}
      : { putMessage: (entry: StoreMessageEntry) => inner.putMessage!(entry) }),
    ...(inner.messages === undefined
      ? {}
      : {
          messages: (query: StoreMessageQuery) =>
            measure(
              () => inner.messages!(query),
              () => query.limit,
            ),
        }),
    ...(inner.putCoverage === undefined
      ? {}
      : { putCoverage: (coverage: StoreCoverage) => inner.putCoverage!(coverage) }),
    ...(inner.coverage === undefined
      ? {}
      : {
          coverage: (args: { streamId: string; fingerprint: string }) =>
            measure(
              () => inner.coverage!(args),
              () => 1,
            ),
        }),
  }
  return Object.assign(counted, { rowsRead: () => read, resetRowsRead: () => (read = 0) })
}

export type { StoreRow }
