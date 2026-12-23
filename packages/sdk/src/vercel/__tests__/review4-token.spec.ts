import { Database } from 'bun:sqlite'
import { expect, test } from 'bun:test'

import { resumableRoute } from '../resume-route'
import { appendProjection, resumePointOfStore } from '../resume-store'
import { assistant } from '../__tests__/resume-fixture'
import { memoryEventStore } from '../../streams/memory'
import { ESqlDialect, sqlEventStore, type SqlRunner, type SqlValue } from '../../streams/sql'
import type { RemoteEventStore } from '../../streams/port'

const runner =
  (db: Database): SqlRunner =>
  async (sql: string, params = []) => {
    if (/^\s*(select|with)\b/i.test(sql) || /returning\b/i.test(sql))
      return db.prepare(sql).all(...(params as SqlValue[])) as Record<string, unknown>[]
    db.prepare(sql).run(...(params as SqlValue[]))
    return []
  }

for (const kind of ['memory', 'sqlite'] as const)
  test(`${kind}: changing the store rejects the old token as remote.md and limits.md promise`, async () => {
    const databases: Database[] = []
    const storeOf = (): RemoteEventStore => {
      if (kind === 'memory') return memoryEventStore()
      const db = new Database(':memory:')
      databases.push(db)
      return sqlEventStore({ dialect: ESqlDialect.Sqlite, query: runner(db) })
    }
    const old = storeOf()
    const next = storeOf()
    for (const [store, prefix] of [
      [old, 'a'],
      [next, 'b'],
    ] as const) {
      const rows = [assistant(1, 'first', `${prefix}1`), assistant(2, 'second', `${prefix}2`)].map(
        (row) => ({ id: row.event.id as string, event: row.event }),
      )
      await appendProjection({ store, streamId: 's', rows, options: {} })
    }
    const point = await resumePointOfStore({ store: old, streamId: 's', last: 1 })
    const body = await (
      await resumableRoute({ store: next, streamId: 's', follow: false })(
        new Request('https://x.test', { headers: { 'Last-Event-ID': point.resumeFrom } }),
      )
    ).text()
    for (const db of databases) db.close()
    const starts = body
      .split('\n')
      .filter((line) => line.startsWith('data: {'))
      .map((line) => JSON.parse(line.slice(6)) as { type: string; messageId?: string })
      .filter((chunk) => chunk.type === 'start')
      .map((chunk) => chunk.messageId)
    expect(starts).toEqual(['b1', 'b2'])
  })
