import { expect, test } from 'bun:test'
import { Database } from 'bun:sqlite'

import { ESqlDialect, sqlEventStore } from '../sql'

test('a SQL read returns the head without a window over the remaining suffix', async () => {
  const db = new Database(':memory:')
  const statements: string[] = []
  const store = sqlEventStore({
    dialect: ESqlDialect.Sqlite,
    query: async (sql, values = []) => {
      if (sql.startsWith('SELECT cursor, event')) statements.push(sql)
      return db.query(sql).all(...values) as Record<string, unknown>[]
    },
  })
  for (let index = 1; index <= 10_000; index += 1)
    await store.append({
      streamId: 's',
      rows: [{ id: `e${String(index)}`, event: { type: 'noop' } as never }],
    })
  const page = await store.read({ streamId: 's', after: 0, limit: 1 })
  db.close()
  expect(statements).toHaveLength(1)
  expect(statements[0]?.includes('OVER (')).toBe(false)
  expect(page.rows.map((row) => row.cursor)).toEqual([1])
  expect(page.head).toBe(10_000)
})

test('the head subquery uses the row primary key instead of scanning every row', () => {
  const db = new Database(':memory:')
  db.run(`CREATE TABLE atlas_sdk_stream_row (
    stream_id TEXT, cursor INTEGER, id TEXT, seq INTEGER, event TEXT,
    PRIMARY KEY (stream_id, cursor), UNIQUE (stream_id, id))`)
  const plan = db
    .query(
      `EXPLAIN QUERY PLAN SELECT cursor, event,
         (SELECT COALESCE(MAX(h.cursor), 0) FROM atlas_sdk_stream_row AS h
          WHERE h.stream_id = atlas_sdk_stream_row.stream_id) AS head
       FROM atlas_sdk_stream_row
       WHERE stream_id = ? AND cursor > ? ORDER BY cursor ASC LIMIT ?`,
    )
    .all('s', 0, 1) as Array<{ detail: string }>
  db.close()
  const details = plan.map((entry) => entry.detail).join('\n')
  expect(details).not.toContain('SCAN atlas_sdk_stream_row\n')
  expect(details).toContain('USING COVERING INDEX')
})
