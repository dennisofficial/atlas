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
  snapshots: StoreSnapshot[]
  messages: StoreMessageEntry[]
}

const streamOf = (streams: Map<string, Stream>, streamId: string): Stream => {
  const found = streams.get(streamId)
  if (found !== undefined) return found
  const created: Stream = { rows: [], byId: new Map(), snapshots: [], messages: [] }
  streams.set(streamId, created)
  return created
}

const headOf = (stream: Stream): number => stream.rows.at(-1)?.cursor ?? 0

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
  const rows = stream.rows.filter((row) => row.cursor > args.after).slice(0, limit)
  return { rows, head: headOf(stream) }
}

const snapshotKey = (snapshot: StoreSnapshot): string =>
  `${snapshot.fingerprint}:${String(snapshot.rowCursor)}:${String(snapshot.position)}`

const newestSnapshot = (args: {
  stream: Stream
  fingerprint: string
  atOrBeforeRow: number
  atOrBeforePosition?: number | undefined
}): StoreSnapshot | undefined => {
  let found: StoreSnapshot | undefined
  for (const snapshot of args.stream.snapshots) {
    if (snapshot.fingerprint !== args.fingerprint) continue
    if (snapshot.rowCursor > args.atOrBeforeRow) continue
    if (args.atOrBeforePosition !== undefined && snapshot.position > args.atOrBeforePosition)
      continue
    if (found === undefined || snapshot.rowCursor > found.rowCursor) found = snapshot
  }
  return found
}

/**
 * The event store for tests and examples. It keeps every stream in memory and loses it when the
 * process exits.
 */
export const memoryEventStore = (): RemoteEventStore => {
  const streams = new Map<string, Stream>()
  return {
    append: async (args: StoreAppendArgs) => appendTo(streamOf(streams, args.streamId), args.rows),
    read: async (args) => readFrom(streamOf(streams, args.streamId), args),
    head: async ({ streamId }) => headOf(streamOf(streams, streamId)),
    putSnapshot: async (snapshot) => {
      const stream = streamOf(streams, snapshot.streamId)
      const key = snapshotKey(snapshot)
      if (!stream.snapshots.some((current) => snapshotKey(current) === key))
        stream.snapshots.push(snapshot)
    },
    snapshotAt: async (query: StoreSnapshotQuery) => {
      const stream = streamOf(streams, query.streamId)
      return stream.snapshots.find(
        (snapshot) =>
          snapshot.fingerprint === query.fingerprint &&
          snapshot.rowCursor === query.rowCursor &&
          snapshot.position === query.position,
      )
    },
    latestSnapshot: async (query) =>
      newestSnapshot({
        stream: streamOf(streams, query.streamId),
        fingerprint: query.fingerprint,
        atOrBeforeRow: query.atOrBeforeRow,
      }),
    putMessage: async (entry) => {
      const stream = streamOf(streams, entry.streamId)
      const at = stream.messages.findIndex(
        (current) =>
          current.fingerprint === entry.fingerprint && current.messageId === entry.messageId,
      )
      if (at === -1) stream.messages.push(entry)
      else stream.messages[at] = entry
    },
    messages: async (query: StoreMessageQuery) => {
      const stream = streamOf(streams, query.streamId)
      const matching = stream.messages
        .filter((entry) => entry.fingerprint === query.fingerprint)
        .sort((left, right) => left.position - right.position)
      const at =
        query.before === undefined
          ? matching.length
          : matching.findIndex((entry) => entry.messageId === query.before)
      const slice = at === -1 ? [] : matching.slice(0, at)
      return slice.slice(Math.max(0, slice.length - query.limit))
    },
  }
}

/** A store whose reads count how many rows they returned, for tests of the cost model. */
export const countingEventStore = (
  inner: RemoteEventStore,
): RemoteEventStore & { rowsRead(): number; resetRowsRead(): void } => {
  let read = 0
  const counted = {
    ...inner,
    read: async (args: StoreReadArgs) => {
      const page = await inner.read(args)
      read += page.rows.length
      return page
    },
    append: (args: StoreAppendArgs) => inner.append(args),
  }
  return Object.assign(counted, { rowsRead: () => read, resetRowsRead: () => (read = 0) })
}

export type { StoreRow }
