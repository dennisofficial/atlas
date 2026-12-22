import { expect, test } from 'bun:test'
import { Database } from 'bun:sqlite'

import { ESqlDialect, sqlEventStore } from '../../streams/sql'
import { appendProjection, resumePointOfStore } from '../resume-store'
import { resumableRoute } from '../resume-route'
import { storeTokenOfParsed } from '../resume-store'
import { assistant, user } from './resume-fixture'

test('a SQL head checkpoint does not shadow a later start at the same projection position', async () => {
  const db = new Database(':memory:')
  const inner = sqlEventStore({
    dialect: ESqlDialect.Sqlite,
    query: async (sql, values = []) => db.query(sql).all(...values) as Record<string, unknown>[],
  })
  await appendProjection({
    store: inner,
    streamId: 's',
    options: {},
    rows: [user(1), user(2), user(3)].map((row) => ({ id: row.event.id ?? '', event: row.event })),
  })
  await appendProjection({
    store: inner,
    streamId: 's',
    options: {},
    rows: [assistant(4, 'visible')].map((row) => ({ id: row.event.id ?? '', event: row.event })),
  })
  const point = await resumePointOfStore({ store: inner, streamId: 's', last: 1 })
  const parsed = storeTokenOfParsed(point.resumeFrom)
  if (parsed === undefined) throw new Error('token did not parse')
  const anchor = await inner.snapshotAt?.({ streamId: 's', ...parsed })
  let returned = 0
  const store = {
    ...inner,
    read: async (args: Parameters<typeof inner.read>[0]) => {
      const page = await inner.read(args)
      returned += page.rows.length
      return page
    },
  }
  await (
    await resumableRoute({ store, streamId: 's', follow: false })(
      new Request('https://x.test', { headers: { 'Last-Event-ID': point.resumeFrom } }),
    )
  ).text()
  db.close()
  expect({ kind: anchor?.kind, returned }).toEqual({ kind: 'start', returned: 1 })
})
