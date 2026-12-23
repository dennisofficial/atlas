import { expect, test } from 'bun:test'

import type { RemoteStoredEvent } from '../../remote/types'
import { countingEventStore, memoryEventStore } from '../../streams/memory'
import type { StoreRow } from '../../streams/port'
import { sqliteEventStore } from '../../streams/sqlite'
import { appendProjection, resumePointOfStore, storeFingerprintOf } from '../resume-store'
import { resumableRoute } from '../resume-route'
import { resumeTokenOf } from '../resume-token'
import { rowHashOf } from '../row-hash'
import { assistant, chunk, messagesOf, type Frame } from './resume-fixture'

const options = { includeToolResults: true }

const rowsOf = (rows: readonly RemoteStoredEvent[]): StoreRow[] =>
  rows.map((row) => ({ id: row.event.id ?? `row-${row.cursor}`, event: row.event }))

const framesOfText = (body: string): Frame[] =>
  body.split('\n\n').flatMap((frame) => {
    const id = /^id: (.+)$/m.exec(frame)?.[1]
    const data = /^data: (.+)$/m.exec(frame)?.[1]
    if (id === undefined || data === undefined || data === '[DONE]') return []
    return [{ id, chunk: JSON.parse(data) as Frame['chunk'] }]
  })

const read = async (store: Parameters<typeof resumableRoute>[0]['store'], token?: string) => {
  const route = resumableRoute({ store, streamId: 's', follow: false, options })
  const response = await route(
    new Request('https://x.test', {
      headers: token === undefined ? {} : { 'Last-Event-ID': token },
    }),
  )
  return framesOfText(await response.text())
}

for (const [name, make] of [
  ['memory', memoryEventStore],
  ['sqlite', () => sqliteEventStore(':memory:')],
] as const) {
  test(`${name}: reconnect at a message start skips previous-message closing chunks`, async () => {
    const store = make()
    await appendProjection({
      store,
      streamId: 's',
      rows: rowsOf([
        chunk(1, { type: 'text-start', id: 't' }),
        chunk(2, { type: 'text-delta', id: 't', text: 'first' }),
        assistant(3, 'second', 'r2'),
      ]),
      options,
    })
    const whole = await read(store)
    const token = whole.find(
      (frame) => frame.chunk.type === 'start' && frame.chunk.messageId === 'r2',
    )?.id
    expect(token).toBeDefined()
    expect(await messagesOf(await read(store, token))).toEqual((await messagesOf(whole)).slice(-1))
  })

  test(`${name}: a token matching only a head snapshot falls back to a full replay`, async () => {
    const store = make()
    await appendProjection({ store, streamId: 's', rows: rowsOf([assistant(1, 'one')]), options })
    const token = resumeTokenOf({
      rowCursor: 1,
      position: 0,
      anchorHash: rowHashOf(assistant(1, 'one').event),
      fingerprint: storeFingerprintOf(options),
    })
    expect(await read(store, token)).toEqual(await read(store))
  })

  test(`${name}: raw appends after an indexed prefix do not disappear on reload`, async () => {
    const store = make()
    await appendProjection({ store, streamId: 's', rows: rowsOf([assistant(1, 'one')]), options })
    await store.append({ streamId: 's', rows: rowsOf([assistant(2, 'two', 'r2')]) })
    const point = await resumePointOfStore({ store, streamId: 's', last: 50, options })
    expect(point.messages).toEqual(await messagesOf(await read(store)))
  })
}

test('a snapshot-capable store without optional head still takes the reconnect fast path', async () => {
  const inner = memoryEventStore()
  await appendProjection({
    store: inner,
    streamId: 's',
    rows: [assistant(1, 'one', 'r1'), assistant(2, 'two', 'r2'), assistant(3, 'three', 'r3')].map(
      (row) => ({ id: row.event.id ?? `row-${row.cursor}`, event: row.event }),
    ),
    options: {},
  })
  const point = await resumePointOfStore({ store: inner, streamId: 's', last: 1 })
  const counted = countingEventStore(inner)
  let rowsReturned = 0
  const store = {
    ...counted,
    read: async (args: Parameters<typeof counted.read>[0]) => {
      const page = await counted.read(args)
      if (args.after > 0) rowsReturned += page.rows.length
      return page
    },
  }
  const { head, ...withoutHead } = store
  expect(head).toBeDefined()
  counted.resetRowsRead()
  const route = resumableRoute({ store: withoutHead, streamId: 's', follow: false })
  await (
    await route(new Request('https://x.test', { headers: { 'Last-Event-ID': point.resumeFrom } }))
  ).text()
  expect(rowsReturned).toBeLessThanOrEqual(1)
  expect(counted.rowsRead()).toBeLessThanOrEqual(12)
})

test('a store without message-index coverage falls back to the whole log', async () => {
  const store = memoryEventStore()
  await appendProjection({
    store,
    streamId: 's',
    rows: rowsOf([assistant(1, 'one'), assistant(2, 'two', 'r2')]),
    options,
  })
  const { coverage, ...noCoverage } = store
  const point = await resumePointOfStore({ store: noCoverage, streamId: 's', last: 50, options })
  expect(point.messages.map((message) => message.id)).toEqual(['r1', 'r2'])
})
