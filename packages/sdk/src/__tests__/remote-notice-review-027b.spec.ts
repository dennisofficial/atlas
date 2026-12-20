import { expect, test } from 'bun:test'

import { durableEventSink } from '../remote/durable-sink'
import { createEventHub } from '../remote/hub'
import { MAX_BATCH_BYTES } from '../remote/http'
import { uiMessagesOf } from '../vercel/messages'
import { chunksOf, row, source, storeOf } from './remote-027b-fixture'

test('oversized durable rows emit a visible notice without breaking the stored replay', async () => {
  const store = storeOf()
  const sink = durableEventSink({
    agent: { history: async () => [row(1, 'x'.repeat(MAX_BATCH_BYTES + 10)), row(2, 'After')] },
    url: 'http://app.test',
    streamId: 't1',
    intervalMs: 0,
    maxStringBytes: MAX_BATCH_BYTES * 2,
    maxEventBytes: MAX_BATCH_BYTES * 2,
    fetch: store.fetch,
  })
  await sink.close()
  expect(sink.stats()).toMatchObject({ cursor: 2, pending: 0, dropped: 1 })
  expect(store.events[0]).toMatchObject({ type: 'stream-error', dropped: 1 })
  expect((await chunksOf(store.events)).some((chunk) => chunk.type === 'error')).toBe(true)
  const messages = await uiMessagesOf(source(store.events))
  expect(
    messages.some((message) =>
      message.parts.some((part) => part.type === 'text' && part.text === 'After'),
    ),
  ).toBe(true)
  expect(
    messages.some((message) =>
      message.parts.some((part) => part.type === 'text' && part.text.includes('too large')),
    ),
  ).toBe(true)
})

test('oversized-row marker dedups when a new sink resends the same runtime', async () => {
  const store = storeOf()
  const makeSink = () =>
    durableEventSink({
      agent: { history: async () => [row(1, 'x'.repeat(MAX_BATCH_BYTES + 10))] },
      url: 'http://app.test',
      streamId: 't1',
      intervalMs: 0,
      fetch: store.fetch,
    })
  await makeSink().close()
  await makeSink().close()
  expect(store.events).toHaveLength(1)
})

test('a whole-log resend larger than the hub identity window does not redraw old rows', () => {
  const hub = createEventHub({ maxEventsPerStream: 1, maxRetainedEvents: 1 })
  const rows = [row(1), row(2), row(3), row(4), row(5)]
  hub.accept({ streamId: 't1', epoch: 'old', seq: 0, events: rows })
  hub.accept({ streamId: 't1', epoch: 'new', seq: 0, events: rows })
  expect(hub.cursor('t1')).toBe(5)
  hub.close()
})

test('the hub stores a row newer than its sequence high-water mark', () => {
  const hub = createEventHub()
  hub.accept({ streamId: 't1', seq: 0, events: [row(1)] })
  hub.accept({ streamId: 't1', seq: 1, events: [row(2)] })
  expect(hub.cursor('t1')).toBe(2)
  hub.close()
})
