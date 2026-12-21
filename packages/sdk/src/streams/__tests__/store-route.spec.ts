import { expect, test } from 'bun:test'
import type { UIMessageChunk } from 'ai'

import { eventBatchHandler } from '../../remote/server'
import { resumableRoute } from '../../vercel/resume-route'
import { appendProjection, messagesBefore, resumePointOfStore } from '../../vercel/resume-store'
import { messagesOf } from '../../vercel/__tests__/resume-fixture'
import { matrixOptions, matrixRows } from '../../vercel/__tests__/resume-matrix-rows'
import { memoryEventStore } from '../memory'
import type { RemoteEventStore, StoreRow } from '../port'

const ROWS: readonly StoreRow[] = matrixRows.map((row) => ({
  id: row.event.id ?? `row-${String(row.cursor)}`,
  event: row.event,
}))

type Frame = { id: string; chunk: UIMessageChunk }

const framesOf = async (response: Response): Promise<Frame[]> => {
  const text = await response.text()
  return text.split('\n\n').flatMap((frame) => {
    if (frame.trim() === '' || frame.includes('[DONE]')) return []
    const id = /^id: (.+)$/m.exec(frame)?.[1]
    const data = /^data: (.*)$/m.exec(frame)?.[1]
    if (id === undefined || data === undefined) return []
    return [{ id, chunk: JSON.parse(data) as UIMessageChunk }]
  })
}

const served = async (args: {
  store: RemoteEventStore
  token?: string | undefined
}): Promise<Frame[]> => {
  const route = resumableRoute({
    store: args.store,
    streamId: 's1',
    options: matrixOptions,
    follow: false,
  })
  const request = new Request('https://atlas.test/stream', {
    headers: args.token === undefined ? {} : { 'Last-Event-ID': args.token },
  })
  return framesOf(await route(request))
}

const filled = async (rows: readonly StoreRow[]): Promise<RemoteEventStore> => {
  const store = memoryEventStore()
  await appendProjection({ store, streamId: 's1', rows, options: matrixOptions })
  return store
}

test('the store-backed route draws the uninterrupted message list', async () => {
  const store = await filled(ROWS)
  const frames = await served({ store })
  const whole = await served({ store })
  expect(await messagesOf(frames)).toEqual(await messagesOf(whole))
  expect(frames.length).toBeGreaterThan(40)
})

test('a reconnect at every frame rebuilds the list through a snapshot', async () => {
  const store = await filled(ROWS)
  const all = await served({ store })
  const expected = await messagesOf(all)
  for (const [index, frame] of all.entries()) {
    const prefix = await messagesOf(all.slice(0, index + 1))
    prefix.pop()
    const replay = await messagesOf(await served({ store, token: frame.id }))
    expect({ index, rebuilt: [...prefix, ...replay] }).toEqual({ index, rebuilt: expected })
  }
})

test('a reload at every stored prefix catches up with the grown store', async () => {
  const full = await messagesOf(await served({ store: await filled(ROWS) }))
  for (const size of ROWS.keys()) {
    const prefix = ROWS.slice(0, size)
    const store = await filled(prefix)
    const point = await resumePointOfStore({
      store,
      streamId: 's1',
      last: 100,
      options: matrixOptions,
    })
    const rest = ROWS.slice(size)
    if (rest.length > 0)
      await appendProjection({ store, streamId: 's1', rows: rest, options: matrixOptions })
    const replay = await messagesOf(await served({ store, token: point.resumeFrom }))
    const rebuilt = [...point.messages.slice(0, -1), ...replay]
    expect({ size, rebuilt }).toEqual({ size, rebuilt: full })
  }
})

test('a mismatch in the projection fingerprint replays the whole log', async () => {
  const store = await filled(ROWS)
  const all = await served({ store })
  const tampered = all[3]?.id.replace(/\.[0-9a-f]+$/, '.0000000000000000') ?? ''
  expect(await served({ store, token: tampered })).toEqual(all)
})

test('resumePointOfStore returns the last messages and the token of the last start', async () => {
  const store = await filled(ROWS)
  const all = await served({ store })
  const point = await resumePointOfStore({
    store,
    streamId: 's1',
    last: 3,
    options: matrixOptions,
  })
  const expected = await messagesOf(all)
  expect(point.messages).toEqual(expected.slice(-3))
  expect((await served({ store, token: point.resumeFrom })).length).toBeGreaterThan(0)
})

test('eventBatchHandler with a store appends and answers the high-water mark', async () => {
  const store = memoryEventStore()
  const handler = eventBatchHandler({ store, projection: matrixOptions })
  const batch = {
    streamId: 's1',
    epoch: 'e',
    seq: 0,
    events: matrixRows.map((row) => row.event),
  }
  const post = await handler(
    new Request('https://atlas.test/events', { method: 'POST', body: JSON.stringify(batch) }),
  )
  expect(await post.json()).toMatchObject({ stored: true, duplicate: false, cursor: 40 })
  const get = await handler(new Request('https://atlas.test/events?stream=s1'))
  expect(await get.json()).toEqual({ cursor: 40 })
  const point = await resumePointOfStore({
    store,
    streamId: 's1',
    last: 2,
    options: matrixOptions,
  })
  expect(point.messages.length).toBe(2)
})

test('a store without snapshots or message entries falls back to the whole log', async () => {
  const store = await filled(ROWS)
  delete (store as { putSnapshot?: unknown }).putSnapshot
  delete (store as { snapshotAt?: unknown }).snapshotAt
  delete (store as { latestSnapshot?: unknown }).latestSnapshot
  delete (store as { putMessage?: unknown }).putMessage
  delete (store as { messages?: unknown }).messages
  const point = await resumePointOfStore({
    store,
    streamId: 's1',
    last: 10,
    options: matrixOptions,
  })
  const all = await messagesOf(await served({ store }))
  expect(point.messages).toEqual(all)
  const older = await messagesBefore({
    store,
    streamId: 's1',
    before: all.at(-1)?.id ?? '',
    limit: 2,
    options: matrixOptions,
  })
  expect(older).toEqual(all.slice(-3, -1))
})

test('messagesBefore pages back from a message without reading forward rows', async () => {
  const store = await filled(ROWS)
  const all = await messagesOf(await served({ store }))
  const last = all.at(-1)
  if (last === undefined) throw new Error('no messages')
  const page = await messagesBefore({
    store,
    streamId: 's1',
    before: last.id,
    limit: 2,
    options: matrixOptions,
  })
  expect(page).toEqual(all.slice(-3, -1))
})
