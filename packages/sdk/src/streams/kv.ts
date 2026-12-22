import type { RemoteEvent, RemoteStoredEvent } from '../remote/types'
import type {
  RemoteEventStore,
  StoreAppendArgs,
  StoreAppendResult,
  StoreCoverage,
  StoreMessageEntry,
  StoreMessageQuery,
  StoreReadArgs,
  StoreReadResult,
  StoreSnapshot,
  StoreSnapshotQuery,
} from './port'
import { uniqueRowsOf } from './port'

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
const MAX = Number.MAX_SAFE_INTEGER

const pad = (value: number): string => String(value).padStart(16, '0')

const inverted = (value: number): number => MAX - value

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
 * order. Snapshots and message entries are keyed by an inverted row or position, so the newest one
 * is the first key a `list` returns. Cursor allocation is read-modify-write, so one writer per
 * stream is the contract, which the durable sink already keeps.
 */
export const kvEventStore = (options: KvEventStoreOptions): RemoteEventStore => {
  const root = options.prefix ?? 'atlas-stream'
  const client = options.client
  const base = (streamId: string): string => `${root}:${encodeURIComponent(streamId)}`
  const headKey = (streamId: string): string => `${base(streamId)}:head`
  const coverageKey = (streamId: string, fingerprint: string): string =>
    `${base(streamId)}:coverage:${fingerprint}`
  const rowKey = (streamId: string, cursor: number): string =>
    `${base(streamId)}:row:${pad(cursor)}`
  const idKey = (streamId: string, id: string): string =>
    `${base(streamId)}:id:${encodeURIComponent(id)}`
  const snapPrefix = (streamId: string, fingerprint: string): string =>
    `${base(streamId)}:snap:${fingerprint}:`
  const snapKey = (snapshot: StoreSnapshot): string =>
    `${snapPrefix(snapshot.streamId, snapshot.fingerprint)}${pad(inverted(snapshot.rowCursor))}:${pad(
      inverted(snapshot.position),
    )}:${snapshot.kind ?? 'start'}`
  const messagePrefix = (streamId: string, fingerprint: string): string =>
    `${base(streamId)}:msg:${fingerprint}:`
  const messageKey = (entry: StoreMessageEntry): string =>
    `${messagePrefix(entry.streamId, entry.fingerprint)}${pad(inverted(entry.position))}`
  const messageIdKey = (streamId: string, fingerprint: string, messageId: string): string =>
    `${base(streamId)}:msgid:${fingerprint}:${encodeURIComponent(messageId)}`

  const headOf = async (streamId: string): Promise<number> => {
    const raw = await client.get(headKey(streamId))
    return raw === undefined ? 0 : Number(raw)
  }

  /**
   * A row's id key is its reservation and is written before its row, so no later append can
   * allocate a cursor over a row that already exists. The head is written last, after every row it
   * covers, and a retry of a row reserved above the head writes that row and moves the head.
   */
  const append = async (args: StoreAppendArgs): Promise<StoreAppendResult> => {
    const rows = uniqueRowsOf(args.rows)
    const head = await headOf(args.streamId)
    const found = new Map<string, number>()
    for (const row of rows) {
      const raw = await client.get(idKey(args.streamId, row.id))
      if (raw !== undefined) found.set(row.id, Number(raw))
    }
    let cursor = head
    for (const existing of found.values()) cursor = Math.max(cursor, existing)
    const fresh = rows.filter((row) => !found.has(row.id)).length
    for (const row of rows) {
      const known = found.get(row.id)
      if (known !== undefined) {
        if (known > head) await client.set(rowKey(args.streamId, known), JSON.stringify(row.event))
        continue
      }
      cursor += 1
      await client.set(idKey(args.streamId, row.id), String(cursor))
      await client.set(rowKey(args.streamId, cursor), JSON.stringify(row.event))
      found.set(row.id, cursor)
    }
    if (cursor !== head) await client.set(headKey(args.streamId), String(cursor))
    const stored: RemoteStoredEvent[] = args.rows.map((row) => ({
      cursor: found.get(row.id) ?? cursor,
      event: row.event as RemoteEvent,
    }))
    return { stored: fresh > 0, duplicate: rows.length > 0 && fresh === 0, cursor, rows: stored }
  }

  const read = async (args: StoreReadArgs): Promise<StoreReadResult> => {
    const keys = await client.list({
      prefix: `${base(args.streamId)}:row:`,
      ...(args.after > 0 ? { startAfter: rowKey(args.streamId, args.after) } : {}),
      limit: args.limit ?? PAGE,
    })
    const rows: RemoteStoredEvent[] = []
    for (const key of keys) {
      const event = parse<RemoteEvent>(await client.get(key))
      if (event === undefined) continue
      rows.push({ cursor: Number(key.slice(key.lastIndexOf(':') + 1)), event })
    }
    return { rows, head: await headOf(args.streamId) }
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
            kind: 'start',
            rowCursor: query.rowCursor,
            position: query.position,
            chunkCount: 0,
            state: undefined,
          }),
        ),
      ),
    latestSnapshot: async (query) => {
      if (query.atOrBeforeRow < 0) return undefined
      const keys = await client.list({
        prefix: snapPrefix(query.streamId, query.fingerprint),
        startAfter: `${snapPrefix(query.streamId, query.fingerprint)}${pad(
          inverted(query.atOrBeforeRow + 1),
        )}:${pad(MAX)}`,
        limit: 1,
      })
      const key = keys[0]
      return key === undefined ? undefined : parse<StoreSnapshot>(await client.get(key))
    },
    putMessage: async (entry) => {
      await client.set(messageKey(entry), JSON.stringify(entry))
      await client.set(
        messageIdKey(entry.streamId, entry.fingerprint, entry.messageId),
        String(entry.position),
      )
    },
    messageAt: async (query) => {
      const position = await client.get(
        messageIdKey(query.streamId, query.fingerprint, query.messageId),
      )
      if (position === undefined) return undefined
      return parse<StoreMessageEntry>(
        await client.get(
          messageKey({
            streamId: query.streamId,
            fingerprint: query.fingerprint,
            messageId: query.messageId,
            rowCursor: 0,
            position: Number(position),
            chunkCount: 0,
          }),
        ),
      )
    },
    messages: async (query: StoreMessageQuery) => {
      const before =
        query.before === undefined
          ? undefined
          : await client.get(messageIdKey(query.streamId, query.fingerprint, query.before))
      if (query.before !== undefined && before === undefined) return []
      const keys = await client.list({
        prefix: messagePrefix(query.streamId, query.fingerprint),
        ...(before === undefined
          ? {}
          : {
              startAfter: `${messagePrefix(query.streamId, query.fingerprint)}${pad(
                inverted(Number(before)),
              )}`,
            }),
        limit: query.limit,
      })
      const entries: StoreMessageEntry[] = []
      for (const key of keys) {
        const entry = parse<StoreMessageEntry>(await client.get(key))
        if (entry !== undefined) entries.push(entry)
      }
      return entries.reverse()
    },
    putCoverage: async (coverage: StoreCoverage) => {
      const key = coverageKey(coverage.streamId, coverage.fingerprint)
      const held = parse<number>(await client.get(key))
      if (held === undefined || coverage.rowCursor > held)
        await client.set(key, String(coverage.rowCursor))
    },
    coverage: async ({ streamId, fingerprint }) =>
      parse<number>(await client.get(coverageKey(streamId, fingerprint))),
  }
}
