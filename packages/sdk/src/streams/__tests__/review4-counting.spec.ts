import { expect, test } from 'bun:test'

import { countingEventStore } from '../counting'
import { memoryEventStore } from '../memory'
import { assistant } from '../../vercel/__tests__/resume-fixture'

const rows = Array.from({ length: 1000 }, (_, index) => ({
  cursor: index + 1,
  event: assistant(index + 1, 'message').event,
}))

test('an uninstrumented counting store reports the rows an operation returns', async () => {
  const store = countingEventStore({
    append: memoryEventStore().append,
    read: async ({ after, limit = 1000 }) => ({
      rows: rows.filter((row) => row.cursor > after).slice(0, limit),
      head: 1000,
    }),
  })
  await store.read({ streamId: 's', after: 0, limit: 1 })
  expect(store.rowsRead()).toBe(1)
})

test('a store that reports examined work is counted exactly', async () => {
  const inner = memoryEventStore()
  const appended = rows.map((row) => ({ id: row.event.id as string, event: row.event }))
  await inner.append({ streamId: 's', rows: appended })
  const store = countingEventStore(inner)
  await store.read({ streamId: 's', after: 0, limit: 1 })
  expect(store.rowsRead()).toBeGreaterThan(1)
})
