import { expect, test } from 'bun:test'

import { durableEventSink } from '../remote/durable-sink'
import { createEventHub } from '../remote/hub'
import { batchRowsOf, eventBatchHandler } from '../remote/server'
import type { RemoteBatch, RemoteEvent } from '../remote/types'

const row = (seq: number) => ({
  type: 'user-said',
  id: `row-${String(seq)}`,
  seq,
  threadId: 'trip',
  text: `user ${String(seq)}`,
  lane: 'operator',
  runId: 'r1',
  depth: 0,
  at: '2026-12-20T00:00:00.000Z',
})

const chunk = {
  type: 'chunk',
  key: { runId: 'r1', step: 0, attempt: 0 },
  chunk: { type: 'tool-input-delta', callId: 'c1', text: 'PRIVATE_INPUT' },
} as unknown as RemoteEvent

const receiver = () => {
  const posted: RemoteEvent[] = []
  const ids = new Set<string>()
  return {
    posted,
    fetch: async (_: string | URL | Request, init?: RequestInit) => {
      const batch = JSON.parse(String(init?.body)) as RemoteBatch
      for (const stored of batchRowsOf(batch)) {
        if (ids.has(stored.id)) continue
        ids.add(stored.id)
        posted.push(stored.event)
      }
      return Response.json({ stored: true })
    },
  }
}

test('policy withholds raw live tool input', async () => {
  const store = receiver()
  const sink = durableEventSink({
    agent: { history: async () => [] },
    url: 'http://app.test',
    streamId: 'trip',
    intervalMs: 0,
    policy: {},
    fetch: store.fetch,
  })
  sink.push(chunk)
  await sink.close()
  expect(JSON.stringify(store.posted)).not.toContain('PRIVATE_INPUT')
})

test('backlog plus live rows preserve durable sequence order', async () => {
  const store = receiver()
  const rows = [row(1), row(2), row(3), row(4)]
  const sink = durableEventSink({
    agent: { history: async () => rows },
    url: 'http://app.test',
    streamId: 'trip',
    intervalMs: 0,
    batchSize: 1,
    fetch: store.fetch,
  })
  sink.push(rows[3] as unknown as RemoteEvent)
  await sink.close()
  expect(store.posted.map((event) => event.id)).toEqual(rows.map((stored) => stored.id))
})

test('a scan must not put the durable text row before its queued deltas', async () => {
  const store = receiver()
  let rows: ReturnType<typeof row>[] = []
  const sink = durableEventSink({
    agent: { history: async () => rows },
    url: 'http://app.test',
    streamId: 'trip',
    intervalMs: 0,
    fetch: store.fetch,
  })
  sink.push(chunk)
  rows = [row(1)]
  await sink.close()
  expect(store.posted.map((event) => event.type)).toEqual(['chunk', 'user-said'])
})

test('409 is not a durable acknowledgement', async () => {
  const rows = [row(1)]
  const sink = durableEventSink({
    agent: { history: async () => rows },
    url: 'http://app.test',
    streamId: 'trip',
    intervalMs: 0,
    fetch: async () => new Response(null, { status: 409 }),
    retryDelayMs: 1,
  })
  await sink.close({ timeoutMs: 10 })
  expect(sink.stats().cursor).toBe(0)
  expect(sink.stats().pending).toBe(1)
})

test('batchRowsOf dedups old event envelopes against new durable rows', () => {
  const record = row(1)
  const old = batchRowsOf({
    streamId: 'trip',
    epoch: 'old',
    seq: 0,
    events: [{ type: 'event', event: record } as unknown as RemoteEvent],
  })
  const resumed = batchRowsOf({ streamId: 'trip', epoch: 'new', seq: 0, events: [record] })
  expect(old[0]?.id).toBe(resumed[0]?.id)
})

test('hub suppresses resent rows even after retention trimmed them', () => {
  const hub = createEventHub({ maxEventsPerStream: 1, maxRetainedEvents: 1 })
  hub.accept({ streamId: 'trip', epoch: 'old', seq: 0, events: [row(1), row(2)] })
  hub.accept({ streamId: 'trip', epoch: 'restarted', seq: 0, events: [row(1), row(2)] })
  expect(hub.cursor('trip')).toBe(2)
  hub.close()
})

test('sink log polling is scheduled even before a push', async () => {
  let timers = 0
  const sink = durableEventSink({
    agent: { history: async () => [row(1)] },
    url: 'http://app.test',
    streamId: 'trip',
    setTimer: () => {
      timers += 1
      return timers
    },
    clearTimer: () => {},
    fetch: async () => Response.json({ stored: true }),
  })
  try {
    expect(timers).toBeGreaterThan(0)
  } finally {
    await sink.close({ timeoutMs: 0 })
  }
})

test('a quiet scan reschedules, and a row appended later is sent without a push', async () => {
  const store = receiver()
  let rows: ReturnType<typeof row>[] = []
  let poll = (): void => {}
  const sink = durableEventSink({
    agent: { history: async () => rows },
    url: 'http://app.test',
    streamId: 'trip',
    setTimer: (callback) => {
      poll = callback
      return 1
    },
    clearTimer: () => {},
    fetch: store.fetch,
  })
  await new Promise((resolve) => setTimeout(resolve, 0))
  rows = [row(1)]
  poll()
  await new Promise((resolve) => setTimeout(resolve, 10))
  await sink.close({ timeoutMs: 50 })
  expect(store.posted.map((event) => event.id)).toEqual(['row-1'])
})

test('default backlog batches fit the provided receiver body limit', async () => {
  const rows = Array.from({ length: 100 }, (_, index) => ({
    ...row(index + 1),
    text: 'x'.repeat(6_000),
  }))
  let accepted = 0
  const handler = eventBatchHandler({
    append: (batch) => {
      accepted += batch.events.length
      return 'stored'
    },
  })
  const sink = durableEventSink({
    agent: { history: async () => rows },
    url: 'http://app.test',
    streamId: 'trip',
    intervalMs: 0,
    retryDelayMs: 1,
    fetch: async (url, init) => handler(new Request(String(url), init)),
  })
  await sink.close({ timeoutMs: 30 })
  expect(accepted).toBe(100)
  expect(sink.stats().pending).toBe(0)
})

test('a missing seq does not stall the durable cursor forever', async () => {
  let calls = 0
  const sink = durableEventSink({
    agent: { history: async () => [row(2)] },
    url: 'http://app.test',
    streamId: 'trip',
    intervalMs: 0,
    retryDelayMs: 1,
    fetch: async () => {
      calls += 1
      return new Response(null, { status: calls < 4 ? 200 : 503 })
    },
  })
  await sink.close({ timeoutMs: 20 })
  expect(sink.stats().cursor).toBe(2)
  expect(calls).toBe(1)
})

test('hub dedups same id inside one batch', () => {
  const hub = createEventHub()
  hub.accept({ streamId: 'trip', epoch: 'old', seq: 0, events: [row(1), row(1)] })
  expect(hub.cursor('trip')).toBe(1)
  hub.close()
})
