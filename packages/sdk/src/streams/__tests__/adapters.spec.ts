import { expect, test } from 'bun:test'
import { Database } from 'bun:sqlite'

import { durableEventSink } from '../../remote/durable-sink'
import { eventBatchHandler } from '../../remote/server'
import type { DurableLogRow, RemoteBatch } from '../../remote/types'
import { assistant, chunk } from '../../vercel/__tests__/resume-fixture'
import { kvEventStore, type KvEventStoreClient } from '../kv'
import { memoryEventStore } from '../memory'
import { ESqlDialect, sqlEventStore, type SqlRunner, type SqlValue } from '../sql'
import { schemaOf, tablesOf } from '../sql-shape'

const deferred = (): { resolve: () => void; promise: Promise<void> } => {
  let resolve = (): void => {}
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { resolve, promise }
}

const sqlRunnerOf =
  (db: Database): SqlRunner =>
  async (sql, params = []) => {
    if (/^\s*(select|with)\b/i.test(sql) || /returning\b/i.test(sql))
      return db.prepare(sql).all(...(params as SqlValue[])) as Readonly<Record<string, unknown>>[]
    db.prepare(sql).run(...(params as SqlValue[]))
    return []
  }

const memoryKv = (): KvEventStoreClient => {
  const values = new Map<string, string>()
  return {
    get: async (key) => values.get(key),
    set: async (key, value) => {
      values.set(key, value)
    },
    list: async ({ prefix, startAfter, limit }) =>
      [...values.keys()]
        .filter((key) => key.startsWith(prefix) && (startAfter === undefined || key > startAfter))
        .sort()
        .slice(0, limit ?? 1000),
  }
}

test('SQL append cursors cannot become visible before older rows commit', async () => {
  const db = new Database(':memory:')
  const query = sqlRunnerOf(db)
  const blocked = deferred()
  const release = deferred()
  const store = sqlEventStore({
    dialect: ESqlDialect.Sqlite,
    query: async (sql, params) => {
      if (sql.includes('INSERT INTO atlas_sdk_stream_row') && params?.[1] === 'a') {
        blocked.resolve()
        await release.promise
      }
      return query(sql, params)
    },
  })
  const first = store.append({
    streamId: 's',
    rows: [{ id: 'a', event: assistant(1, 'one').event }],
  })
  await blocked.promise
  await store.append({ streamId: 's', rows: [{ id: 'b', event: assistant(2, 'two').event }] })
  const seen = await store.read({ streamId: 's', after: 0 })
  release.resolve()
  await first
  const after = await store.read({ streamId: 's', after: seen.rows.at(-1)?.cursor ?? 0 })
  expect([...seen.rows, ...after.rows].map((row) => row.event.id).sort()).toEqual(['e1', 'e2'])
})

test('a SQL batch stores one row for a repeated id and reports its persisted cursor', async () => {
  const store = sqlEventStore({
    dialect: ESqlDialect.Sqlite,
    query: sqlRunnerOf(new Database(':memory:')),
  })
  const row = { id: 'a', event: assistant(1, 'one').event }
  const result = await store.append({ streamId: 's', rows: [row, row] })
  const persisted = await store.read({ streamId: 's', after: 0 })
  expect(persisted.rows.length).toBe(1)
  expect(result.rows.map((entry) => entry.cursor)).toEqual(
    persisted.rows.flatMap((entry) => [entry.cursor, entry.cursor]),
  )
})

test('a SQL append never publishes a cursor above a row it has not stored', async () => {
  const db = new Database(':memory:')
  const store = sqlEventStore({ dialect: ESqlDialect.Sqlite, query: sqlRunnerOf(db) })
  await store.append({ streamId: 's', rows: [{ id: 'a', event: assistant(1, 'one').event }] })
  await store.append({ streamId: 's', rows: [{ id: 'b', event: assistant(2, 'two').event }] })
  const head = await store.head?.({ streamId: 's' })
  const rows = await store.read({ streamId: 's', after: 0 })
  expect(head).toBe(2)
  expect(rows.rows.map((row) => row.cursor)).toEqual([1, 2])
  expect(rows.head).toBe(2)
})

test('the SQL conflict clause names a real column of every table on each dialect', () => {
  const statements = schemaOf(tablesOf('atlas_sdk_stream_'))
  const columnsOf = (sql: string): string[] =>
    [...sql.matchAll(/^\s+(\w+) /gm)].map((match) => match[1] ?? '')
  const columns = new Map<string, string[]>()
  for (const statement of statements) {
    const name = /CREATE TABLE IF NOT EXISTS (\w+)/.exec(statement)?.[1]
    if (name !== undefined) columns.set(name, columnsOf(statement))
  }
  const columnOf = (sql: string): string =>
    /ON DUPLICATE KEY UPDATE (\w+) = \1/.exec(sql)?.[1] ?? ''
  const checked: string[] = []
  const mysql = sqlEventStore({
    dialect: ESqlDialect.Mysql,
    query: async (sql) => {
      if (!sql.startsWith('INSERT INTO')) return []
      const table = /INSERT INTO (\w+)/.exec(sql)?.[1] ?? ''
      const column = columnOf(sql)
      if (column === '' || !(columns.get(table) ?? []).includes(column))
        throw new Error(`unknown conflict column ${column} on ${table}`)
      checked.push(table)
      return []
    },
  })
  return Promise.all([
    mysql.putSnapshot?.({
      streamId: 's',
      fingerprint: 'f',
      rowCursor: 1,
      position: 1,
      chunkCount: 1,
      state: {},
    }),
    mysql.putMessage?.({
      streamId: 's',
      fingerprint: 'f',
      messageId: 'm',
      rowCursor: 1,
      position: 1,
      chunkCount: 1,
    }),
  ]).then(() => expect(checked).toEqual(['atlas_sdk_stream_snapshot', 'atlas_sdk_stream_message']))
})

test('a KV batch dedups a repeated row id inside that batch', async () => {
  const store = kvEventStore({ client: memoryKv() })
  const row = { id: 'a', event: assistant(1, 'one').event }
  const result = await store.append({ streamId: 's', rows: [row, row] })
  const rows = await store.read({ streamId: 's', after: 0 })
  expect(rows.rows.length).toBe(1)
  expect(result.rows.map((entry) => entry.cursor)).toEqual([1, 1])
})

test('a KV retry after a failed head write preserves earlier rows', async () => {
  const inner = memoryKv()
  let fail = true
  const client: KvEventStoreClient = {
    ...inner,
    set: async (key, value) => {
      if (key.endsWith(':head') && fail) {
        fail = false
        throw new Error('KV unavailable')
      }
      await inner.set(key, value)
    },
  }
  const store = kvEventStore({ client })
  const first = { streamId: 's', rows: [{ id: 'a', event: assistant(1, 'one').event }] }
  await expect(store.append(first)).rejects.toThrow('KV unavailable')
  await store.append(first)
  await store.append({ streamId: 's', rows: [{ id: 'b', event: assistant(2, 'two').event }] })
  const rows = await store.read({ streamId: 's', after: 0 })
  expect(rows.rows.map((row) => row.event.id)).toEqual(['e1', 'e2'])
})

test('a KV retry after a failed row write stores the row once', async () => {
  const inner = memoryKv()
  let fail = true
  const client: KvEventStoreClient = {
    ...inner,
    set: async (key, value) => {
      if (key.includes(':row:') && fail) {
        fail = false
        throw new Error('KV unavailable')
      }
      await inner.set(key, value)
    },
  }
  const store = kvEventStore({ client })
  const first = { streamId: 's', rows: [{ id: 'a', event: assistant(1, 'one').event }] }
  await expect(store.append(first)).rejects.toThrow('KV unavailable')
  await store.append(first)
  await store.append({ streamId: 's', rows: [{ id: 'b', event: assistant(2, 'two').event }] })
  const rows = await store.read({ streamId: 's', after: 0 })
  expect(rows.rows.map((row) => [row.cursor, row.event.id])).toEqual([
    [1, 'e1'],
    [2, 'e2'],
  ])
})

test('the durable sink resends a durable row that arrived after live chunks', async () => {
  const store = memoryEventStore()
  const handler = eventBatchHandler({ store })
  const rows = [assistant(1, 'one').event, assistant(2, 'two').event] as DurableLogRow[]
  const seed: RemoteBatch = {
    streamId: 's',
    epoch: 'old',
    seq: 0,
    events: [
      chunk(1, { type: 'text-start', id: 't' }).event,
      chunk(2, { type: 'text-delta', id: 't', text: 'one' }).event,
      rows[0]!,
    ],
  }
  await handler(
    new Request('https://x.test/events', { method: 'POST', body: JSON.stringify(seed) }),
  )
  const kept = new Map<string, string>()
  const checkpoint = {
    read: async (threadId: string, key: string) => kept.get(`${threadId}:${key}`),
    write: async (threadId: string, key: string, value: string) => {
      kept.set(`${threadId}:${key}`, value)
    },
  }
  const sink = durableEventSink({
    url: 'https://x.test/events',
    streamId: 's',
    intervalMs: 0,
    agent: {
      history: async (options) => rows.filter((row) => row.seq > (options?.after ?? 0)),
      runtime: { checkpoint },
    },
    fetch: async (url, init) => handler(new Request(String(url), init)),
  })
  await sink.flush()
  await sink.close()
  const saved = await store.read({ streamId: 's', after: 0 })
  expect(saved.rows.some((row) => row.event.id === rows[1]?.id)).toBe(true)
})
