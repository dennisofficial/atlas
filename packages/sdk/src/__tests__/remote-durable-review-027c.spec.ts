import { expect, test } from 'bun:test'

import { eventPolicyEgressOf } from '../event-policy'
import { durableEventSink } from '../remote/durable-sink'
import { createEventHub } from '../remote/hub'
import { MAX_BATCH_BYTES } from '../remote/http'
import type { DurableLogRow, RemoteBatch, RemoteEvent } from '../remote/types'
import { ended, row, storeOf } from './remote-027b-fixture'

const stepEnded = {
  type: 'step-end',
  key: { runId: 'r1', step: 0, attempt: 0 },
} as unknown as RemoteEvent

test('a queued end followed by a new chunk must not deadlock the durable backlog', async () => {
  const store = storeOf()
  let releaseFirst: (rows: readonly DurableLogRow[]) => void = () => {}
  let scans = 0
  const first = new Promise<readonly DurableLogRow[]>((resolve) => {
    releaseFirst = resolve
  })
  const sink = durableEventSink({
    agent: {
      history: async () => {
        scans += 1
        if (scans === 1) return first
        await Bun.sleep(1)
        return [row(1, 'Hello')]
      },
    },
    url: 'http://app.test',
    streamId: 't1',
    intervalMs: 0,
    fetch: store.fetch,
  })
  sink.push(ended)
  sink.push({
    type: 'chunk',
    key: { runId: 'r2', step: 0, attempt: 0 },
    chunk: { type: 'text-delta', id: 'p2', text: 'Next' },
  } as unknown as RemoteEvent)
  releaseFirst([row(1, 'Hello')])
  await sink.close({ timeoutMs: 40 })
  expect(sink.stats()).toMatchObject({ cursor: 1, pending: 0 })
  expect(store.events.some((event) => event.type === 'assistant-said')).toBe(true)
})

test('a queued step end followed by the next step must send the pending row first', async () => {
  const store = storeOf()
  let rows: readonly DurableLogRow[] = []
  let releaseFirst: (rows: readonly DurableLogRow[]) => void = () => {}
  let scans = 0
  const first = new Promise<readonly DurableLogRow[]>((resolve) => {
    releaseFirst = resolve
  })
  const sink = durableEventSink({
    agent: {
      history: async () => {
        scans += 1
        if (scans === 1) return first
        await Bun.sleep(1)
        return rows
      },
    },
    url: 'http://app.test',
    streamId: 't1',
    intervalMs: 0,
    fetch: store.fetch,
  })
  sink.push(stepEnded)
  sink.push({
    type: 'chunk',
    key: { runId: 'r1', step: 1, attempt: 0 },
    chunk: { type: 'text-delta', id: 'p2', text: 'Next' },
  } as unknown as RemoteEvent)
  rows = [row(1, 'Hello')]
  releaseFirst(rows)
  await sink.close({ timeoutMs: 40 })
  expect(sink.stats()).toMatchObject({ cursor: 1, pending: 0 })
  expect(store.events.map((event) => event.type)).toEqual(['assistant-said', 'step-end', 'chunk'])
})

test('an oversized marker carries the withheld row sequence', async () => {
  const bodies: RemoteBatch[] = []
  const rows = [row(1, 'x'.repeat(MAX_BATCH_BYTES + 10)), row(2)]
  const sink = durableEventSink({
    agent: { history: async () => rows },
    url: 'http://app.test',
    streamId: 't1',
    intervalMs: 0,
    batchSize: 1,
    maxStringBytes: MAX_BATCH_BYTES * 2,
    maxEventBytes: MAX_BATCH_BYTES * 2,
    fetch: async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body)) as RemoteBatch)
      return Response.json({ stored: true })
    },
  })
  await sink.close()
  const marker = bodies
    .flatMap((body) => body.events)
    .find((event) => event.type === 'stream-error')
  expect(marker?.seq).toBe(1)
})

test('an event policy keeps the withheld row sequence on a stream error', () => {
  const egress = eventPolicyEgressOf({ includeErrorText: false })
  const marker: RemoteEvent = {
    type: 'stream-error',
    seq: 4,
    id: 'oversized:row-4',
    message: 'x',
    dropped: 1,
  }
  const [outward] = egress(marker)
  expect(outward).toMatchObject({ type: 'stream-error', seq: 4, id: 'oversized:row-4', dropped: 1 })
})

test('the hub must not repeat an oversized marker after its id window expires', async () => {
  const hub = createEventHub({ maxEventsPerStream: 1, maxRetainedEvents: 1 })
  const rows = [row(1, 'x'.repeat(MAX_BATCH_BYTES + 10)), row(2), row(3), row(4), row(5), row(6)]
  const makeSink = () =>
    durableEventSink({
      agent: { history: async () => rows },
      url: 'http://app.test',
      streamId: 't1',
      intervalMs: 0,
      batchSize: 1,
      fetch: async (_url, init) => {
        const result = hub.accept(JSON.parse(String(init?.body)) as RemoteBatch)
        return Response.json({ stored: result === 'stored', duplicate: result === 'duplicate' })
      },
    })
  try {
    await makeSink().close()
    const firstCursor = hub.cursor('t1')
    await makeSink().close()
    expect(hub.cursor('t1')).toBe(firstCursor)
  } finally {
    hub.close()
  }
})
