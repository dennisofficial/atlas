import { expect, test } from 'bun:test'

import { durableEventSink } from '../remote/durable-sink'
import { eventBatchHandler } from '../remote/server'
import type { DurableLogRow, RemoteEvent } from '../remote/types'
import { redactValues } from '../redact'
import { childExits, delta, drawnOf, ended, row, storeOf } from './remote-027b-fixture'

test('a nonduplicate append decline must not acknowledge a durable row', async () => {
  let declined = 0
  const handler = eventBatchHandler({
    append: () => {
      declined += 1
      return { stored: false }
    },
  })
  const sink = durableEventSink({
    agent: { history: async () => [row(1)] },
    url: 'http://app.test',
    streamId: 't1',
    intervalMs: 0,
    retryDelayMs: 1,
    fetch: async (url, init) => handler(new Request(String(url), init)),
  })
  await sink.close({ timeoutMs: 20 })
  expect(declined).toBeGreaterThan(0)
  expect(sink.stats()).toMatchObject({ cursor: 0, pending: 1 })
})

test('an explicit declined append answer keeps the cursor too', async () => {
  const handler = eventBatchHandler({ append: () => 'declined' })
  const response = await handler(
    new Request('http://app.test/events', {
      method: 'POST',
      body: JSON.stringify({ streamId: 't1', seq: 0, events: [row(1)] }),
    }),
  )
  expect(await response.json()).toEqual({ stored: false, duplicate: false })
})

test('a verified duplicate still moves the cursor', async () => {
  const handler = eventBatchHandler({ append: () => 'duplicate' })
  const sink = durableEventSink({
    agent: { history: async () => [row(1)] },
    url: 'http://app.test',
    streamId: 't1',
    intervalMs: 0,
    fetch: async (url, init) => handler(new Request(String(url), init)),
  })
  await sink.close()
  expect(sink.stats()).toMatchObject({ cursor: 1, pending: 0 })
})

test('redaction after a strict policy also covers remaining names on both paths', async () => {
  const store = storeOf()
  const secret = 'EVERY_FIELD_SENTINEL_20261220'
  const strict = {
    includeToolInputs: false,
    includeToolResults: false,
    includeReasoning: false,
    includeUserMessages: false,
    includeErrorText: false,
    includeAssistantText: false,
    includePaths: false,
  }
  const named = { ...row(1), type: 'tool-called', name: secret, callId: 'c1', input: { secret } }
  const sink = durableEventSink({
    agent: { history: async () => [named] },
    url: 'http://app.test',
    streamId: 't1',
    intervalMs: 0,
    policy: strict,
    redact: redactValues([secret]),
    fetch: store.fetch,
  })
  sink.push({
    type: 'chunk',
    key: { runId: 'r1', step: 0, attempt: 0 },
    chunk: { type: 'tool-call', callId: 'c2', name: secret, input: { secret } },
  } as unknown as RemoteEvent)
  await sink.close()
  expect(JSON.stringify(store.events)).not.toContain(secret)
})

test('a chunk pushed while history is awaited must precede its durable row', async () => {
  const store = storeOf()
  let resolveScan: (rows: DurableLogRow[]) => void = () => {}
  let calls = 0
  const sink = durableEventSink({
    agent: {
      history: () =>
        ++calls === 1
          ? new Promise((resolve) => {
              resolveScan = resolve
            })
          : Promise.resolve([row(1, 'Hello')]),
    },
    url: 'http://app.test',
    streamId: 't1',
    intervalMs: 0,
    fetch: store.fetch,
  })
  sink.push(delta('Hello'))
  resolveScan([row(1, 'Hello')])
  await sink.close()
  expect(store.events.map((event) => event.type)).toEqual(['chunk', 'assistant-said'])
  expect(await drawnOf(store.events)).toBe('Hello')
})

test('a later scan holds its row until the live tallies for that run are sent', async () => {
  const store = storeOf()
  let rows: DurableLogRow[] = []
  let scans = 0
  const sink = durableEventSink({
    agent: {
      history: async () => {
        scans += 1
        if (scans === 2) rows = [row(1, 'Hello')]
        return rows
      },
    },
    url: 'http://app.test',
    streamId: 't1',
    intervalMs: 0,
    fetch: store.fetch,
  })
  await sink.flush()
  const waiting = sink.flush()
  sink.push(delta('Hello'))
  await waiting
  await sink.close()
  expect(store.events.map((event) => event.type)).toEqual(['chunk', 'assistant-said'])
})

test('a partial live prefix followed by a dropped batch draws its durable text once', async () => {
  const store = storeOf()
  let rows: DurableLogRow[] = []
  let offline = false
  const sink = durableEventSink({
    agent: { history: async () => rows },
    url: 'http://app.test',
    streamId: 't1',
    intervalMs: 0,
    fetch: (url, init) =>
      offline ? Promise.resolve(new Response(null, { status: 500 })) : store.fetch(url, init),
  })
  await sink.flush()
  sink.push(delta('Hello '))
  await sink.flush()
  offline = true
  sink.push(delta('world'))
  await sink.flush()
  offline = false
  rows = [row(1, 'Hello world')]
  sink.push(rows[0]!)
  sink.push(ended)
  await sink.close()
  expect(sink.stats().dropped).toBe(1)
  expect(await drawnOf(store.events)).toBe('Hello world')
})

test('a dropped live block with no accepted prefix is drawn once from the durable row', async () => {
  const store = storeOf()
  let rows: DurableLogRow[] = []
  let offline = true
  const sink = durableEventSink({
    agent: { history: async () => rows },
    url: 'http://app.test',
    streamId: 't1',
    intervalMs: 0,
    fetch: (url, init) =>
      offline ? Promise.resolve(new Response(null, { status: 500 })) : store.fetch(url, init),
  })
  sink.push(delta('Hello world'))
  await sink.flush()
  offline = false
  rows = [row(1, 'Hello world')]
  await sink.close()
  expect(sink.stats().dropped).toBe(1)
  expect(await drawnOf(store.events)).toBe('Hello world')
})

test('redactor-held live suffix must not be posted after the durable text', async () => {
  const store = storeOf()
  let rows: DurableLogRow[] = []
  const sink = durableEventSink({
    agent: { history: async () => rows },
    url: 'http://app.test',
    streamId: 't1',
    intervalMs: 0,
    redact: redactValues(['OTHER_SECRET']),
    fetch: store.fetch,
  })
  await sink.flush()
  sink.push(delta('Hello'))
  rows = [row(1, 'Hello')]
  sink.push(rows[0]!)
  await sink.flush()
  sink.push(ended)
  await sink.close()
  expect(await drawnOf(store.events)).toBe('Hello')
})

test('closing an idle sink cancels its poll and lets the process finish', async () => {
  const result = await childExits(
    `const sink = durableEventSink({url:'http://app.test',streamId:'t1',agent:{history:async()=>[]},fetch:async()=>new Response(null,{status:200})}); await sink.close(); console.log('closed');`,
  )
  expect(result.stdout).toContain('closed')
  expect(result.result).toBe('exited 0')
})

test('autonomous polling must not keep an otherwise finished process alive', async () => {
  const result = await childExits(
    `const sink = durableEventSink({url:'http://app.test',streamId:'t1',agent:{history:async()=>[]},fetch:async()=>new Response(null,{status:200})}); await sink.flush(); console.log('finished');`,
  )
  expect(result.stdout).toContain('finished')
  expect(result.result).toBe('exited 0')
})

test('close must clear an outstanding retry sleep so the process can finish', async () => {
  const result = await childExits(
    `const sink = durableEventSink({url:'http://app.test',streamId:'t1',intervalMs:0,retryDelayMs:10000,agent:{history:async()=>[{type:'x',seq:1,id:'row1'}]},fetch:async()=>new Response(null,{status:500})}); await sink.close({timeoutMs:10}); console.log('closed');`,
  )
  expect(result.stdout).toContain('closed')
  expect(result.result).toBe('exited 0')
})

test('pending counts the rows a declined batch is still retrying', async () => {
  const handler = eventBatchHandler({ append: () => ({ stored: false }) })
  const sink = durableEventSink({
    agent: { history: async () => [row(1), row(2)] },
    url: 'http://app.test',
    streamId: 't1',
    intervalMs: 0,
    retryDelayMs: 50,
    fetch: async (url, init) => handler(new Request(String(url), init)),
  })
  await new Promise((resolve) => setTimeout(resolve, 20))
  expect(sink.stats()).toMatchObject({ cursor: 0, pending: 2 })
  await sink.close({ timeoutMs: 10 })
})
