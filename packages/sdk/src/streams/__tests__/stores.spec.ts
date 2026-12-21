import { describe, expect, test } from 'bun:test'
import { Database } from 'bun:sqlite'

import { eventStoreContract } from '../contract'
import { kvEventStore, type KvEventStoreClient } from '../kv'
import { memoryEventStore } from '../memory'
import { sqlEventStore, type SqlRunner, type SqlValue } from '../sql'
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
      return sqlEventStore({ query: sqlRunnerOf(db), dialect: 'sqlite' })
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
