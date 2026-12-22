import { expect, test } from 'bun:test'

import { durableEventSink } from '../../remote/durable-sink'
import { resumableRoute } from '../../vercel/resume-route'
import { appendProjection, messagesBefore, resumePointOfStore } from '../../vercel/resume-store'
import { countingEventStore, memoryEventStore } from '../memory'
import type { StoreRow } from '../port'

const TOTAL = 100_000
const MESSAGES = 60
const PER_MESSAGE = 100
const RECENT_ROWS = 10
const PROBES = 32

const row = (args: {
  seq: number
  type: string
  runId: string
  extra?: Record<string, unknown>
}): StoreRow => ({
  id: `e${String(args.seq)}`,
  event: {
    id: `e${String(args.seq)}`,
    seq: args.seq,
    type: args.type,
    runId: args.runId,
    threadId: 't1',
    depth: 0,
    epoch: 0,
    at: '2026-12-20T00:00:00Z',
    prevHash: 'h',
    ...args.extra,
  } as never,
})

const result = (seq: number, runId: string): StoreRow =>
  row({ seq, type: 'tool-result', runId, extra: { name: 'bash', callId: 'c1', output: 'ok' } })

const logOf = (): StoreRow[] => {
  let seq = 0
  const rows: StoreRow[] = []
  rows.push(
    row({
      seq: (seq += 1),
      type: 'tool-called',
      runId: 'filler',
      extra: { name: 'bash', callId: 'c1', input: {} },
    }),
  )
  const filler = TOTAL - 1 - MESSAGES * (PER_MESSAGE + 1) - RECENT_ROWS
  for (let index = 0; index < filler; index += 1) rows.push(result((seq += 1), 'filler'))
  for (let message = 0; message < MESSAGES; message += 1) {
    const runId = `m${String(message)}`
    rows.push(
      row({
        seq: (seq += 1),
        type: 'assistant-said',
        runId,
        extra: { parts: [{ type: 'text', text: `m${String(message)}` }] },
      }),
    )
    for (let index = 0; index < PER_MESSAGE; index += 1) rows.push(result((seq += 1), runId))
  }
  rows.push(
    row({
      seq: (seq += 1),
      type: 'assistant-said',
      runId: 'recent',
      extra: { parts: [{ type: 'text', text: 'recent' }] },
    }),
  )
  for (let index = 0; index < RECENT_ROWS - 1; index += 1) rows.push(result((seq += 1), 'recent'))
  return rows
}

const storeWithLog = async () => {
  const inner = memoryEventStore()
  await appendProjection({ store: inner, streamId: 's1', rows: logOf(), options: {} })
  return { store: countingEventStore(inner) }
}

const served = async (args: { store: ReturnType<typeof countingEventStore>; token?: string }) => {
  const route = resumableRoute({ store: args.store, streamId: 's1', options: {}, follow: false })
  const request = new Request('https://atlas.test/stream', {
    headers: args.token === undefined ? {} : { 'Last-Event-ID': args.token },
  })
  return route(request)
}

test('a reconnect mid-message reads only the open message and newer rows at 100,000 rows', async () => {
  const { store } = await storeWithLog()
  expect(await store.head?.({ streamId: 's1' })).toBe(TOTAL)
  const point = await resumePointOfStore({ store, streamId: 's1', last: 1 })
  store.resetRowsRead()
  const response = await served({ store, token: point.resumeFrom })
  await response.text()
  expect(store.rowsRead()).toBeLessThanOrEqual(RECENT_ROWS + 2 + PROBES)
})

test('a reload of the last 50 messages reads only their rows at 100,000 rows', async () => {
  const { store } = await storeWithLog()
  store.resetRowsRead()
  const point = await resumePointOfStore({
    store,
    streamId: 's1',
    last: 50,
  })
  expect(store.rowsRead()).toBeLessThanOrEqual(50 * (PER_MESSAGE + 1) + 2 + 2 * PROBES)
  expect(point.messages.length).toBe(50)
  expect(
    point.messages
      .at(-1)
      ?.parts.some((part) => part.type === 'dynamic-tool' && part.toolCallId === 'c1'),
  ).toBe(true)
})

test('scroll-back of 50 messages reads only their rows at 100,000 rows', async () => {
  const { store } = await storeWithLog()
  const point = await resumePointOfStore({ store, streamId: 's1', last: 1 })
  const last = point.messages.at(-1)
  if (last === undefined) throw new Error('no message')
  store.resetRowsRead()
  const page = await messagesBefore({
    store,
    streamId: 's1',
    before: last.id,
    limit: 50,
  })
  expect(page.length).toBe(50)
  expect(store.rowsRead()).toBeLessThanOrEqual(50 * (PER_MESSAGE + 1) + 1000 + PROBES)
})

test('a sink poll with no new rows reads none', async () => {
  const { store } = await storeWithLog()
  let reads = 0
  let returned = 0
  const rows = await store.read({ streamId: 's1', after: 0, limit: TOTAL + 1 })
  const sink = durableEventSink({
    url: 'https://atlas.test/events',
    streamId: 's1',
    intervalMs: 0,
    fetch: (async () => {
      throw new Error('no post expected')
    }) as unknown as typeof fetch,
    agent: {
      history: async ({ after = 0 } = {}) => {
        reads += 1
        const found = rows.rows
          .filter((entry) => entry.cursor > after)
          .map((entry) => ({ ...(entry.event as { type: string }), seq: entry.cursor }))
        returned += found.length
        return found
      },
    },
    startCursor: TOTAL,
  })
  await sink.flush()
  expect(sink.stats()).toMatchObject({ cursor: TOTAL, pending: 0 })
  expect(reads).toBe(1)
  expect(returned).toBe(0)
})

test('a VM restart resumes from the runtime checkpoint and sends nothing', async () => {
  const { store } = await storeWithLog()
  const rows = await store.read({ streamId: 's1', after: 0, limit: TOTAL + 1 })
  const sorted = rows.rows.map((entry) => ({
    ...(entry.event as { type: string }),
    seq: entry.cursor,
  }))
  let posts = 0
  let returned = 0
  const checkpoint = {
    read: async () => String(TOTAL),
    write: async () => {},
  }
  const sink = durableEventSink({
    url: 'https://atlas.test/events',
    streamId: 's1',
    intervalMs: 0,
    fetch: (async () => {
      posts += 1
      return Response.json({ stored: true })
    }) as unknown as typeof fetch,
    agent: {
      history: async ({ after = 0 } = {}) => {
        let low = 0
        let high = sorted.length
        while (low < high) {
          const middle = (low + high) >>> 1
          if ((sorted[middle]?.seq ?? 0) <= after) low = middle + 1
          else high = middle
        }
        const found = sorted.slice(low)
        returned += found.length
        return found
      },
      runtime: { checkpoint },
    },
  })
  await sink.flush()
  expect(returned).toBe(0)
  expect(posts).toBe(0)
  expect(sink.stats()).toMatchObject({ cursor: TOTAL, pending: 0, events: 0 })
})
