import { expect, test } from 'bun:test'

import type { RemoteStoredEvent } from '../../remote/types'
import type { RemoteEventStore, StoreRow } from '../../streams/port'
import { memoryEventStore } from '../../streams/memory'
import { sqliteEventStore } from '../../streams/sqlite'
import { assistant, chunk, messagesOf, turnEnd, type Frame } from './resume-fixture'
import {
  appendProjection,
  messagesBefore,
  resumePointOfStore,
  storeFingerprintOf,
  storeTokenOf,
} from '../resume-store'
import { resumableRoute } from '../resume-route'
import { rowHashOf } from '../row-hash'

const rowsOf = (rows: readonly RemoteStoredEvent[]): StoreRow[] =>
  rows.map((row, index) => ({
    id: row.event.id ?? `row-${String(row.cursor)}-${String(index)}`,
    event: row.event,
  }))

const read = async (store: RemoteEventStore, token?: string): Promise<Frame[]> => {
  const route = resumableRoute({ store, streamId: 's', follow: false })
  const response = await route(
    new Request('https://x.test', {
      headers: token === undefined ? {} : { 'Last-Event-ID': token },
    }),
  )
  return (await response.text()).split('\n\n').flatMap((frame) => {
    const id = /^id: (.+)$/m.exec(frame)?.[1]
    const data = /^data: (.+)$/m.exec(frame)?.[1]
    return id !== undefined && data !== undefined && data !== '[DONE]'
      ? [{ id, chunk: JSON.parse(data) }]
      : []
  })
}

test('reload includes the opener created by a leading stream-error notice', async () => {
  const store = memoryEventStore()
  const rows = rowsOf([
    { cursor: 1, event: { type: 'stream-error', message: 'Lost row', dropped: 1 } },
    assistant(2, 'hello'),
  ])
  await appendProjection({ store, streamId: 's', rows, options: {} })
  const whole = await messagesOf(await read(store))
  const point = await resumePointOfStore({ store, streamId: 's', last: 50 })
  expect(point.messages).toEqual(whole)
})

test('incremental append does not mutate a previously stored head snapshot', async () => {
  const store = memoryEventStore()
  const initial = rowsOf([
    chunk(1, { type: 'text-start', id: 't' }),
    chunk(2, { type: 'text-delta', id: 't', text: 'hello ' }),
  ])
  await appendProjection({ store, streamId: 's', rows: initial, options: {} })
  const before = JSON.stringify(
    await store.latestSnapshot?.({
      streamId: 's',
      fingerprint: storeFingerprintOf({}),
      atOrBeforeRow: 2,
    }),
  )
  await appendProjection({
    store,
    streamId: 's',
    rows: rowsOf([chunk(3, { type: 'text-delta', id: 't', text: 'world' })]),
    options: {},
  })
  expect(
    JSON.stringify(
      await store.latestSnapshot?.({
        streamId: 's',
        fingerprint: storeFingerprintOf({}),
        atOrBeforeRow: 2,
      }),
    ),
  ).toBe(before)
})

test('a valid-shaped token ahead of the store falls back to full replay', async () => {
  const store = memoryEventStore()
  await appendProjection({
    store,
    streamId: 's',
    rows: rowsOf([assistant(1, 'hello')]),
    options: {},
  })
  const token = storeTokenOf({
    position: 999,
    rowCursor: 999,
    anchorHash: rowHashOf(undefined),
    fingerprint: storeFingerprintOf({}),
  })
  expect(await read(store, token)).toEqual(await read(store))
})

test('reload replays stored rows when this projection has no message index entries', async () => {
  const store = memoryEventStore()
  await store.append({ streamId: 's', rows: rowsOf([assistant(1, 'hello')]) })
  const point = await resumePointOfStore({ store, streamId: 's', last: 50 })
  expect(point.messages).toEqual(await messagesOf(await read(store)))
})

test('a reload starting at a new message ignores the prior message closing chunk', async () => {
  const store = memoryEventStore()
  await appendProjection({
    store,
    streamId: 's',
    rows: rowsOf([
      chunk(1, { type: 'text-start', id: 't' }),
      chunk(2, { type: 'text-delta', id: 't', text: 'first' }),
      assistant(3, 'second', 'r2'),
    ]),
    options: {},
  })
  const whole = await messagesOf(await read(store))
  const point = await resumePointOfStore({ store, streamId: 's', last: 1 })
  expect(point.messages).toEqual(whole.slice(-1))
})

test('retrying part of a batch cannot change later message token positions', async () => {
  const store = memoryEventStore()
  await appendProjection({
    store,
    streamId: 's',
    rows: rowsOf([
      chunk(1, { type: 'text-start', id: 't' }),
      chunk(2, { type: 'text-delta', id: 't', text: 'hello ' }),
    ]),
    options: {},
  })
  const third = rowsOf([chunk(3, { type: 'text-delta', id: 't', text: 'world' })])
  await appendProjection({ store, streamId: 's', rows: third, options: {} })
  await appendProjection({
    store,
    streamId: 's',
    rows: [...third, ...rowsOf([assistant(4, 'hello world'), assistant(5, 'second', 'r2')])],
    options: {},
  })
  const frames = await read(store)
  const r2 = frames.find((frame) => frame.chunk.type === 'start' && frame.chunk.messageId === 'r2')
  if (r2 === undefined) throw new Error('no r2 frame')
  const point = await resumePointOfStore({ store, streamId: 's', last: 1 })
  expect(point.resumeFrom).toEqual(r2.id)
})

test('a retry repairs projection writes after the rows committed', async () => {
  const inner = memoryEventStore()
  let fail = true
  const store: RemoteEventStore = {
    ...inner,
    putMessage: async (...args) => {
      if (fail) {
        fail = false
        throw new Error('temporary index write error')
      }
      await inner.putMessage?.(...args)
    },
  }
  const args = { store, streamId: 's', rows: rowsOf([assistant(1, 'hello')]), options: {} }
  await expect(appendProjection(args)).rejects.toThrow('temporary index write error')
  await appendProjection(args)
  const point = await resumePointOfStore({ store, streamId: 's', last: 50 })
  expect(point.messages).toEqual(await messagesOf(await read(store)))
})

test('paging works across append-time head snapshots in sqlite', async () => {
  const store = sqliteEventStore(':memory:')
  await appendProjection({
    store,
    streamId: 's',
    rows: rowsOf([assistant(1, 'one', 'r1'), turnEnd(2)]),
    options: {},
  })
  await appendProjection({
    store,
    streamId: 's',
    rows: rowsOf([assistant(3, 'two', 'r2'), turnEnd(4, 'completed', 'r2')]),
    options: {},
  })
  const all = await messagesOf(await read(store))
  const point = await resumePointOfStore({ store, streamId: 's', last: 1 })
  const before = await messagesBefore({
    store,
    streamId: 's',
    before: point.messages[0]?.id ?? '',
    limit: 1,
  })
  expect([...before, ...point.messages]).toEqual(all)
})
