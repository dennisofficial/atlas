import type { RemoteEvent, RemoteStoredEvent } from '../remote/types'

/** One row a store appends, with the id it dedups on. A resend of the same id stores nothing. */
export type StoreRow = { id: string; event: RemoteEvent }

export type StoreAppendArgs = { streamId: string; rows: readonly StoreRow[] }

export type StoreAppendResult = {
  /** `true` when at least one row was new. */
  stored: boolean
  /** `true` when every row was already stored. */
  duplicate: boolean
  /** The highest cursor the store holds for the stream after the append. */
  cursor: number
  /** The stored events for the appended ids, each with its cursor, in the order they were given. */
  rows: readonly RemoteStoredEvent[]
}

export type StoreReadArgs = {
  streamId: string
  /** Return rows with a cursor greater than this. */
  after: number
  /** Rows per read. Defaults to 1000. */
  limit?: number | undefined
}

export type StoreReadResult = {
  rows: readonly RemoteStoredEvent[]
  /** The highest cursor the store holds for the stream, even when the page stopped earlier. */
  head: number
}

/** A projector snapshot at a message start, as the SDK writes it. */
export type StoreSnapshot = {
  streamId: string
  fingerprint: string
  /** The last row the snapshot covers. A resume reads rows after it. */
  rowCursor: number
  /** The chunk position of the message that begins here. */
  position: number
  /** How many chunks the projection had emitted when the snapshot was taken. */
  chunkCount: number
  /** The projector state. Treat it as opaque; only the SDK reads it. */
  state: unknown
}

/** One message the projection drew, so a reload can find the last few without reading the log. */
export type StoreMessageEntry = {
  streamId: string
  fingerprint: string
  messageId: string
  rowCursor: number
  position: number
  chunkCount: number
}

export type StoreSnapshotQuery = {
  streamId: string
  fingerprint: string
  /** The last row the snapshot may cover. */
  rowCursor: number
  position: number
}

export type StoreLatestSnapshotQuery = {
  streamId: string
  fingerprint: string
  atOrBeforeRow: number
}

export type StoreMessageQuery = {
  streamId: string
  fingerprint: string
  limit: number
  /** Return messages that began before this message id. Omit for the newest `limit`. */
  before?: string | undefined
}

/**
 * The few operations any database, KV or object store can answer. Everything above this port — rows,
 * snapshots, paging, tokens — lives in the SDK, so every adapter behaves the same.
 *
 * `putSnapshot`, `snapshotAt`, `latestSnapshot`, `putMessage` and `messages` are optional. Without
 * them the SDK reads the whole log, which is the behaviour of a store that only appends and reads.
 */
export type RemoteEventStore = {
  /** Append rows with a monotonic cursor. Dedup on `(streamId, row id)`. */
  append(args: StoreAppendArgs): Promise<StoreAppendResult>
  /** Read rows after a cursor, oldest first. */
  read(args: StoreReadArgs): Promise<StoreReadResult>
  /** The highest cursor the store holds for a stream, or `0`. */
  head?(args: { streamId: string }): Promise<number>
  /**
   * The highest durable-log row `seq` the store holds for a stream, or `undefined` when it holds
   * none. A sender resumes its log there, so it is a log sequence, not a store cursor.
   */
  lastSeq?(args: { streamId: string }): Promise<number | undefined>
  putSnapshot?(snapshot: StoreSnapshot): Promise<void>
  snapshotAt?(query: StoreSnapshotQuery): Promise<StoreSnapshot | undefined>
  latestSnapshot?(query: StoreLatestSnapshotQuery): Promise<StoreSnapshot | undefined>
  putMessage?(entry: StoreMessageEntry): Promise<void>
  messages?(query: StoreMessageQuery): Promise<readonly StoreMessageEntry[]>
}

export type StoreCapabilities = {
  /** Snapshots let a reconnect start at the open message. */
  snapshots: boolean
  /** Message entries let a reload and scroll-back find the last messages without reading the log. */
  messages: boolean
  head: boolean
}

export const capabilitiesOf = (store: RemoteEventStore): StoreCapabilities => ({
  snapshots:
    typeof store.putSnapshot === 'function' &&
    typeof store.snapshotAt === 'function' &&
    typeof store.latestSnapshot === 'function',
  messages: typeof store.putMessage === 'function' && typeof store.messages === 'function',
  head: typeof store.head === 'function',
})

/** The rows of a batch once each id is taken first-come, so a repeated id stores once. */
export const uniqueRowsOf = (rows: readonly StoreRow[]): StoreRow[] => {
  const seen = new Set<string>()
  const unique: StoreRow[] = []
  for (const row of rows) {
    if (seen.has(row.id)) continue
    seen.add(row.id)
    unique.push(row)
  }
  return unique
}

/** Every row after a cursor, one page at a time, until the store's head. */
export const allRowsOf = async (args: {
  store: RemoteEventStore
  streamId: string
  after: number
  limit?: number | undefined
}): Promise<RemoteStoredEvent[]> => {
  const limit = args.limit ?? 1000
  const rows: RemoteStoredEvent[] = []
  let cursor = args.after
  for (;;) {
    const page = await args.store.read({ streamId: args.streamId, after: cursor, limit })
    for (const row of page.rows) rows.push(row)
    const last = page.rows.at(-1)
    if (last === undefined || page.rows.length < limit || last.cursor >= page.head) return rows
    cursor = last.cursor
  }
}
