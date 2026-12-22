import { expect, test } from 'bun:test'
import { Database } from 'bun:sqlite'

import { countingEventStore, memoryEventStore } from '../../streams/memory'
import { ESqlDialect, sqlEventStore } from '../../streams/sql'
import type { RemoteEventStore } from '../../streams/port'
import { appendProjection, messagesBefore, resumePointOfStore } from '../resume-store'
import { storeFingerprintOf } from '../resume-projection'
import { assistant } from './resume-fixture'

const rows = (count: number) =>
  Array.from({ length: count }, (_, i) => {
    const row = assistant(i + 1, `message ${i + 1}`, `r${i + 1}`)
    return { id: row.event.id ?? `r${i + 1}`, event: row.event }
  })

const sqliteStore = (): RemoteEventStore => {
  const db = new Database(':memory:')
  return sqlEventStore({
    dialect: ESqlDialect.Sqlite,
    query: async (sql, values = []) => db.query(sql).all(...values) as Record<string, unknown>[],
  })
}

for (const kind of ['memory', 'sqlite'] as const) {
  test(`${kind}: failed partial derivation cannot make scroll-back omit uncovered messages`, async () => {
    const inner = kind === 'memory' ? memoryEventStore() : sqliteStore()
    await appendProjection({ store: inner, streamId: 's', rows: rows(1), options: {} })
    const store: RemoteEventStore = {
      ...inner,
      putMessage: async (entry) => {
        if (entry.messageId === 'r2') throw new Error('metadata write failed')
        await inner.putMessage?.(entry)
      },
    }
    await expect(
      appendProjection({ store, streamId: 's', rows: rows(4).slice(1), options: {} }),
    ).rejects.toThrow('metadata write failed')
    expect(await inner.coverage?.({ streamId: 's', fingerprint: storeFingerprintOf({}) })).toBe(1)
    const newer = await resumePointOfStore({ store: inner, streamId: 's', last: 1 })
    const page = await messagesBefore({
      store: inner,
      streamId: 's',
      before: newer.messages[0]?.id ?? '',
      limit: 3,
    })
    expect(page.map((message) => message.id)).toEqual(['r1', 'r2', 'r3'])
  })

  test(`${kind}: an unknown before id gives no scroll-back instead of the latest messages`, async () => {
    const store = kind === 'memory' ? memoryEventStore() : sqliteStore()
    await appendProjection({ store, streamId: 's', rows: rows(3), options: {} })
    const page = await messagesBefore({
      store,
      streamId: 's',
      before: 'not-an-existing-message',
      limit: 2,
    })
    expect(page).toEqual([])
  })
}

test('scrolling to an old page reads that page, not all messages after it', async () => {
  const inner = memoryEventStore()
  await appendProjection({ store: inner, streamId: 's', rows: rows(10000), options: {} })
  const store = countingEventStore(inner)
  const page = await messagesBefore({ store, streamId: 's', before: 'r3', limit: 1 })
  expect(page.map((message) => message.id)).toEqual(['r2'])
  expect(store.rowsRead()).toBeLessThan(1100)
})
