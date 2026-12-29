import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { Pool, type PoolClient } from 'pg'

import type { RemoteEvent } from '../../remote/types'
import { appendProjection, storeFingerprintOf } from '../../vercel/resume-projection'
import { assistant, call, result } from '../../vercel/__tests__/resume-fixture'
import { eventStoreContract } from '../contract'
import type { StoreRow } from '../port'
import { postgresEventStore } from '../postgres'
import { tablesOf } from '../sql-shape'

const databaseUrl = process.env.ATLAS_TEST_DATABASE_URL ?? ''
const made: string[] = []

const prefix = (): string => {
  const name = `sdk_bulk_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}_`
  made.push(name)
  return name
}

const rowsOf = (args: { from: number; count: number; writer?: string }): StoreRow[] =>
  Array.from({ length: args.count }, (_, index) => ({
    id: `${args.writer ?? 'w'}-${String(args.from + index)}`,
    event: {
      type: 'chunk',
      chunk: { text: `${args.writer ?? 'w'}\u0000 '"\\ ${args.from + index}` },
    },
  }))

const textOf = (event: RemoteEvent): string =>
  (event as RemoteEvent & { chunk: { text: string } }).chunk.text

describe.skipIf(databaseUrl === '')('the Postgres event store', () => {
  let pool: Pool

  beforeAll(() => {
    pool = new Pool({ connectionString: databaseUrl, max: 8 })
  })

  afterAll(async () => {
    for (const name of made) {
      const tables = tablesOf(name)
      await pool.query(
        `DROP TABLE IF EXISTS ${tables.row}, ${tables.snapshot}, ${tables.message}, ${tables.coverage}`,
      )
    }
    await pool.end()
  })

  for (const conformance of eventStoreContract(() =>
    postgresEventStore({ db: pool, tablePrefix: prefix() }),
  ))
    test(conformance.name, async () => {
      await conformance.run()
    })

  const countingDb = () => {
    const statements: string[] = []
    const db = {
      query: (text: string, values?: unknown[]) => {
        statements.push(text)
        return pool.query(text, values)
      },
    }
    return { db, statements }
  }

  test('a large batch costs a fixed number of round trips', async () => {
    const { db, statements } = countingDb()
    const store = postgresEventStore({ db, tablePrefix: prefix() })
    await store.append({ streamId: 's', rows: rowsOf({ from: 0, count: 1 }) })
    statements.length = 0
    const appended = await store.append({ streamId: 's', rows: rowsOf({ from: 1, count: 1500 }) })
    expect(statements.length).toBeLessThanOrEqual(3)
    expect(appended.rows.map((row) => row.cursor)).toEqual(
      Array.from({ length: 1500 }, (_, index) => index + 2),
    )
    const read = await store.read({ streamId: 's', after: 0, limit: 2000 })
    expect(read.rows.map((row) => row.event)).toEqual(
      rowsOf({ from: 0, count: 1501 }).map((row) => row.event),
    )
  })

  test('the snapshots of many steps leave together', async () => {
    const { db, statements } = countingDb()
    const store = postgresEventStore({ db, tablePrefix: prefix() })
    const steps = Array.from({ length: 10 }, (_, step) => [
      assistant(step * 3 + 1, `say ${step}`),
      call(step * 3 + 2, 'bash', `c${step}`),
      result(step * 3 + 3, 'bash', `c${step}`),
    ]).flat()
    const rows = steps.map(({ event }) => ({ id: String(event.id), event }))
    await store.head?.({ streamId: 's' })
    statements.length = 0
    await appendProjection({ store, streamId: 's', rows, options: { messagePer: 'step' } })
    expect(statements.length).toBeLessThanOrEqual(8)
    const fingerprint = storeFingerprintOf({ messagePer: 'step' })
    expect(await store.coverage?.({ streamId: 's', fingerprint })).toBe(30)
    expect(await store.messages?.({ streamId: 's', fingerprint, limit: 50 })).toHaveLength(10)
  })

  test('concurrent writers never split a batch or lose a row', async () => {
    const store = postgresEventStore({ db: pool, tablePrefix: prefix() })
    await store.head?.({ streamId: 's' })
    await Promise.all(
      ['a', 'b', 'c', 'd'].map((writer) =>
        store.append({ streamId: 's', rows: rowsOf({ from: 0, count: 200, writer }) }),
      ),
    )
    const { rows } = await store.read({ streamId: 's', after: 0, limit: 1000 })
    const texts = rows.map((row) => textOf(row.event))
    expect(rows).toHaveLength(800)
    expect(texts.filter((text, index) => text[0] !== texts[index - 1]?.[0])).toHaveLength(4)
    for (const writer of ['a', 'b', 'c', 'd'])
      expect(texts.filter((text) => text.startsWith(writer))).toEqual(
        rowsOf({ from: 0, count: 200, writer }).map((row) => textOf(row.event)),
      )
  })

  test('a resend that races the first send stores each row once', async () => {
    const store = postgresEventStore({ db: pool, tablePrefix: prefix() })
    await store.head?.({ streamId: 's' })
    const rows = rowsOf({ from: 0, count: 300 })
    const sends = await Promise.all([1, 2, 3].map(() => store.append({ streamId: 's', rows })))
    for (const send of sends)
      expect(send.rows.map((row) => row.cursor)).toEqual(rows.map((_, index) => index + 1))
    expect((await store.read({ streamId: 's', after: 0 })).rows).toHaveLength(300)
  })

  test('a conflict inside a transaction leaves the transaction usable', async () => {
    const tablePrefix = prefix()
    await postgresEventStore({ db: pool, tablePrefix }).append({
      streamId: 's',
      rows: rowsOf({ from: 0, count: 5 }),
    })
    const client: PoolClient = await pool.connect()
    try {
      await client.query('BEGIN')
      const store = postgresEventStore({ db: client, tablePrefix, createTables: false })
      const appended = await store.append({ streamId: 's', rows: rowsOf({ from: 3, count: 5 }) })
      expect(appended.rows.map((row) => row.cursor)).toEqual([4, 5, 6, 7, 8])
      await client.query('COMMIT')
    } finally {
      client.release()
    }
  })
})
