import { describe, expect, test } from 'bun:test'
import { Database } from 'bun:sqlite'

import { eventStoreContract } from '../contract'
import { kvEventStore, type KvEventStoreClient } from '../kv'
import { memoryEventStore } from '../memory'
import { ESqlDialect, sqlEventStore, type SqlRunner, type SqlValue } from '../sql'
import { sqliteEventStore } from '../sqlite'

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

const adapters = [
  ['memoryEventStore', memoryEventStore],
  ['kvEventStore', () => kvEventStore({ client: memoryKv() })],
  ['sqliteEventStore', () => sqliteEventStore(':memory:')],
  [
    'sqlEventStore over bun:sqlite',
    () => {
      const db = new Database(':memory:')
      return sqlEventStore({ query: sqlRunnerOf(db), dialect: ESqlDialect.Sqlite })
    },
  ],
] as const

for (const [name, makeStore] of adapters) {
  describe(name, () => {
    for (const conformance of eventStoreContract(makeStore))
      test(conformance.name, async () => {
        await conformance.run()
      })
  })
}

test('a KV store finds the newest snapshot and message page past one list page', async () => {
  const store = kvEventStore({ client: memoryKv() })
  for (let index = 0; index < 1500; index += 1) {
    await store.putSnapshot?.({
      streamId: 's',
      fingerprint: 'f',
      rowCursor: index,
      position: index * 2,
      chunkCount: index,
      state: { index },
    })
    await store.putMessage?.({
      streamId: 's',
      fingerprint: 'f',
      messageId: `m${String(index)}`,
      rowCursor: index,
      position: index * 2,
      chunkCount: index,
    })
  }
  const latest = await store.latestSnapshot?.({
    streamId: 's',
    fingerprint: 'f',
    atOrBeforeRow: 1499,
  })
  expect(latest?.rowCursor).toBe(1499)
  const older = await store.latestSnapshot?.({
    streamId: 's',
    fingerprint: 'f',
    atOrBeforeRow: 100,
  })
  expect(older?.rowCursor).toBe(100)
  const newest = await store.messages?.({ streamId: 's', fingerprint: 'f', limit: 2 })
  expect(newest?.map((entry) => entry.messageId)).toEqual(['m1498', 'm1499'])
  const before = await store.messages?.({
    streamId: 's',
    fingerprint: 'f',
    limit: 2,
    before: 'm1000',
  })
  expect(before?.map((entry) => entry.messageId)).toEqual(['m998', 'm999'])
})

test('a store without snapshot or message methods still appends and reads', async () => {
  const store = memoryEventStore()
  delete (store as { putSnapshot?: unknown }).putSnapshot
  delete (store as { snapshotAt?: unknown }).snapshotAt
  delete (store as { latestSnapshot?: unknown }).latestSnapshot
  delete (store as { putMessage?: unknown }).putMessage
  delete (store as { messages?: unknown }).messages
  const appended = await store.append({ streamId: 's', rows: [] })
  expect(appended.cursor).toBe(0)
  expect((await store.read({ streamId: 's', after: 0 })).rows).toEqual([])
})

test('the memory store seeks a snapshot and a message page at 20,000 rows', async () => {
  const store = memoryEventStore()
  for (let index = 0; index < 20_000; index += 1) {
    await store.append({
      streamId: 's',
      rows: [
        { id: `e${String(index)}`, event: { type: 'assistant-said', id: `e${String(index)}` } },
      ],
    })
    if (index % 20 === 0)
      await store.putMessage?.({
        streamId: 's',
        fingerprint: 'f',
        messageId: `m${String(index)}`,
        rowCursor: index,
        position: index,
        chunkCount: index,
      })
    await store.putSnapshot?.({
      streamId: 's',
      fingerprint: 'f',
      rowCursor: index,
      position: index,
      chunkCount: index,
      state: { index },
    })
  }
  const before = store.examinedRows()
  await store.latestSnapshot?.({ streamId: 's', fingerprint: 'f', atOrBeforeRow: 15_000 })
  await store.snapshotAt?.({ streamId: 's', fingerprint: 'f', rowCursor: 12_000, position: 12_000 })
  await store.messages?.({ streamId: 's', fingerprint: 'f', limit: 10 })
  await store.messages?.({ streamId: 's', fingerprint: 'f', limit: 10, before: 'm10000' })
  await store.read({ streamId: 's', after: 19_000 })
  expect(store.examinedRows() - before).toBeLessThan(200)
})
