import type { RemoteEvent, RemoteStoredEvent } from '../remote/types'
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

export type KvListArgs = {
  prefix: string
  startAfter?: string | undefined
  limit?: number | undefined
}

/** The shape Redis, Upstash, Vercel KV, Cloudflare KV and a Durable Object can all answer. */
export type KvEventStoreClient = {
  get(key: string): Promise<string | undefined>
  set(key: string, value: string): Promise<void>
  /** Keys under a prefix, in lexicographic order. `startAfter` is exclusive. */
  list(args: KvListArgs): Promise<readonly string[]>
}

export type KvEventStoreOptions = {
  client: KvEventStoreClient
  /** A key prefix. Defaults to `atlas-stream`. */
  prefix?: string | undefined
}

const PAGE = 1000

const pad = (value: number): string => String(value).padStart(16, '0')

const unpad = (value: string): number => Number(value)

const parse = <T>(value: string | undefined): T | undefined => {
  if (value === undefined) return undefined
  try {
    return JSON.parse(value) as T
  } catch {
    return undefined
  }
}

/**
 * A stream store over `get`, `set` and `list`. It fits any KV or object store that lists keys in
 * order. Cursor allocation is a read-modify-write, so one writer per stream is the contract, which
 * the durable sink already keeps.
 */
export const kvEventStore = (options: KvEventStoreOptions): RemoteEventStore => {
  const root = options.prefix ?? 'atlas-stream'
  const client = options.client
  const base = (streamId: string): string => `${root}:${encodeURIComponent(streamId)}`
  const headKey = (streamId: string): string => `${base(streamId)}:head`
  const rowKey = (streamId: string, cursor: number): string =>
    `${base(streamId)}:row:${pad(cursor)}`
  const idKey = (streamId: string, id: string): string =>
    `${base(streamId)}:id:${encodeURIComponent(id)}`
  const snapKey = (snapshot: StoreSnapshot): string =>
    `${base(snapshot.streamId)}:snap:${snapshot.fingerprint}:${pad(snapshot.rowCursor)}:${pad(snapshot.position)}`
  const messageKey = (entry: StoreMessageEntry): string =>
    `${base(entry.streamId)}:msg:${entry.fingerprint}:${pad(entry.position)}`

  const headOf = async (streamId: string): Promise<number> => {
    const raw = await client.get(headKey(streamId))
    return raw === undefined ? 0 : Number(raw)
  }

  const storedOf = async (
    streamId: string,
    row: StoreRow,
    cursor: number,
  ): Promise<RemoteStoredEvent> => ({ cursor, event: row.event })

  const append = async (args: StoreAppendArgs): Promise<StoreAppendResult> => {
    const head = await headOf(args.streamId)
    const found = new Map<string, number>()
    for (const row of args.rows) {
      const raw = await client.get(idKey(args.streamId, row.id))
      if (raw !== undefined) found.set(row.id, Number(raw))
    }
    const fresh = args.rows.filter((row) => !found.has(row.id))
    let cursor = head
    for (const row of fresh) {
      cursor += 1
      await client.set(rowKey(args.streamId, cursor), JSON.stringify(row.event))
      await client.set(idKey(args.streamId, row.id), String(cursor))
      found.set(row.id, cursor)
    }
    if (cursor !== head) await client.set(headKey(args.streamId), String(cursor))
    const rows: RemoteStoredEvent[] = []
    for (const row of args.rows)
      rows.push(await storedOf(args.streamId, row, found.get(row.id) ?? cursor))
    return { stored: fresh.length > 0, duplicate: fresh.length === 0, cursor, rows }
  }

  const read = async (args: StoreReadArgs): Promise<StoreReadResult> => {
    const limit = args.limit ?? PAGE
    const keys = await client.list({
      prefix: `${base(args.streamId)}:row:`,
      ...(args.after > 0 ? { startAfter: rowKey(args.streamId, args.after) } : {}),
      limit,
    })
    const rows: RemoteStoredEvent[] = []
    for (const key of keys) {
      const event = parse<RemoteEvent>(await client.get(key))
      if (event === undefined) continue
      rows.push({ cursor: unpad(key.slice(key.lastIndexOf(':') + 1)), event })
    }
    return { rows, head: await headOf(args.streamId) }
  }

  const snapshotsOf = async (streamId: string, fingerprint: string): Promise<StoreSnapshot[]> => {
    const keys = await client.list({
      prefix: `${base(streamId)}:snap:${fingerprint}:`,
      limit: PAGE,
    })
    const snapshots: StoreSnapshot[] = []
    for (const key of keys) {
      const snapshot = parse<StoreSnapshot>(await client.get(key))
      if (snapshot !== undefined) snapshots.push(snapshot)
    }
    return snapshots
  }

  const entriesOf = async (streamId: string, fingerprint: string): Promise<StoreMessageEntry[]> => {
    const keys = await client.list({
      prefix: `${base(streamId)}:msg:${fingerprint}:`,
      limit: PAGE,
    })
    const entries: StoreMessageEntry[] = []
    for (const key of keys) {
      const entry = parse<StoreMessageEntry>(await client.get(key))
      if (entry !== undefined) entries.push(entry)
    }
    return entries.sort((left, right) => left.position - right.position)
  }

  return {
    append,
    read,
    head: async ({ streamId }) => headOf(streamId),
    putSnapshot: async (snapshot) => {
      await client.set(snapKey(snapshot), JSON.stringify(snapshot))
    },
    snapshotAt: async (query: StoreSnapshotQuery) =>
      parse<StoreSnapshot>(
        await client.get(
          snapKey({
            streamId: query.streamId,
            fingerprint: query.fingerprint,
            rowCursor: query.rowCursor,
            position: query.position,
            chunkCount: 0,
            state: undefined,
          }),
        ),
      ),
    latestSnapshot: async (query) => {
      const snapshots = (await snapshotsOf(query.streamId, query.fingerprint)).filter(
        (snapshot) => snapshot.rowCursor <= query.atOrBeforeRow,
      )
      snapshots.sort(
        (left, right) => left.rowCursor - right.rowCursor || left.position - right.position,
      )
      return snapshots.at(-1)
    },
    putMessage: async (entry) => {
      await client.set(messageKey(entry), JSON.stringify(entry))
    },
    messages: async (query: StoreMessageQuery) => {
      const entries = await entriesOf(query.streamId, query.fingerprint)
      const before =
        query.before === undefined
          ? entries
          : entries.slice(
              0,
              Math.max(
                0,
                entries.findIndex((entry) => entry.messageId === query.before),
              ),
            )
      return before.slice(Math.max(0, before.length - query.limit))
    },
  }
}
