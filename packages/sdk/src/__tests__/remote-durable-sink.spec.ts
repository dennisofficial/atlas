import { describe, expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'

import { createAgent, restoreChat, sqliteRuntime, uiMessagesOf } from '../index'
import { durableEventSink } from '../remote/durable-sink'
import { createEventHub } from '../remote/hub'
import { batchRowsOf, eventBatchHandler, type AppendResult } from '../remote/server'
import { eventSource } from '../remote/source'
import type { RemoteBatch, RemoteEvent } from '../remote/types'
import type { ChatMessage } from '../vercel/chat-types'

type Stored = { cursor: number; event: RemoteEvent }

const fetchOf = (
  handle: (input: string | URL | Request, init?: RequestInit) => Promise<Response>,
): typeof fetch => Object.assign(handle, { preconnect: (_url: string | URL): void => undefined })

const openStore = () => {
  const rows: Stored[] = []
  const seen = new Set<string>()
  let cursor = 0
  const append = (batch: RemoteBatch): AppendResult => {
    const fresh = batchRowsOf(batch).filter((row) => !seen.has(row.id))
    if (fresh.length === 0) return 'duplicate'
    for (const row of fresh) {
      seen.add(row.id)
      rows.push({ cursor: (cursor += 1), event: row.event })
    }
    return { stored: true, cursor }
  }
  const handler = eventBatchHandler({ append })
  const post = fetchOf(async (_input, init) => {
    const batch = JSON.parse(String(init?.body)) as RemoteBatch
    return Response.json(append(batch))
  })
  return { rows, append, handler, post }
}

const openAgent = (args: {
  path?: string | undefined
  steps?: readonly ScriptedModelStep[] | undefined
}) => {
  const runtime = sqliteRuntime(args.path ?? ':memory:')
  const agent = createAgent({
    model: new ScriptedModel([...(args.steps ?? [])]),
    runtime,
    threadId: 'trip',
    analytics: false,
  })
  return { runtime, agent }
}

const idsOf = (rows: readonly Stored[]): string[] =>
  rows.flatMap((row) => (row.event.id === undefined ? [] : [row.event.id]))

const assistantMessages = (messages: readonly ChatMessage[]): ChatMessage[] =>
  messages.filter((message) => message.role === 'assistant')

const spokenOf = (messages: readonly ChatMessage[]): string[] =>
  assistantMessages(messages).flatMap((message) =>
    message.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])),
  )

const deferred = () => {
  let resolve = (): void => {}
  const promise = new Promise<void>((settle) => {
    resolve = settle
  })
  return { promise, resolve }
}

const twoAnswers: readonly ScriptedModelStep[] = [
  { text: 'the first answer' },
  { text: 'the second answer' },
]

describe('the durable sink', () => {
  test('a sink that dies mid-batch is replaced, and every row lands once in order', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'sdk-durable-sink-'))
    const path = join(directory, 'thread.sqlite')
    const store = openStore()
    const first = openAgent({ path, steps: twoAnswers })

    let calls = 0
    const reached = deferred()
    const crashing = fetchOf(async (_input, init) => {
      calls += 1
      if (calls === 1)
        return Response.json(store.append(JSON.parse(String(init?.body)) as RemoteBatch))
      reached.resolve()
      return new Promise<Response>(() => {})
    })
    const dying = durableEventSink({
      url: 'http://app.test/events',
      streamId: 'trip',
      agent: first.agent,
      fetch: crashing,
      batchSize: 2,
      intervalMs: 0,
    })

    try {
      await first.agent.send('go')
      await first.agent.send('again')
      dying.push({ type: 'turn-end' })
      await reached.promise
      expect(dying.stats().events).toBeGreaterThan(0)
    } finally {
      await first.runtime.close()
    }

    const second = openAgent({ path })
    const resumed = durableEventSink({
      url: 'http://app.test/events',
      streamId: 'trip',
      agent: second.agent,
      fetch: store.post,
      batchSize: 2,
      intervalMs: 0,
    })
    try {
      await resumed.close()
      const rows = await second.agent.history()
      expect(idsOf(store.rows)).toEqual(rows.map((row) => row.id))
      expect(new Set(idsOf(store.rows)).size).toBe(rows.length)
      expect(resumed.stats()).toMatchObject({ cursor: rows.at(-1)?.seq, pending: 0, dropped: 0 })
    } finally {
      await second.runtime.close()
      await rm(directory, { recursive: true, force: true })
    }
  })

  test('a server that refuses for a while still gets every row once it recovers', async () => {
    const store = openStore()
    const { runtime, agent } = openAgent({ steps: twoAnswers.slice(0, 1) })
    let failures = 3
    const flaky = fetchOf(async (input, init) => {
      if (failures > 0) {
        failures -= 1
        return new Response(null, { status: 500 })
      }
      return store.post(input, init)
    })
    const sink = durableEventSink({
      url: 'http://app.test/events',
      streamId: 'trip',
      agent,
      fetch: flaky,
      batchSize: 5,
      intervalMs: 0,
      retryDelayMs: 1,
      wait: async () => {},
    })
    try {
      await agent.send('go')
      sink.push({ type: 'turn-end' })
      await sink.close()
      const rows = await agent.history()
      expect(sink.stats().failed).toBeGreaterThan(0)
      expect(sink.stats()).toMatchObject({ pending: 0, dropped: 0 })
      expect(idsOf(store.rows)).toEqual(rows.map((row) => row.id))
    } finally {
      await runtime.close()
    }
  })

  test('after a crash and an outage the stored replay matches the VM', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'sdk-durable-sink-'))
    const path = join(directory, 'thread.sqlite')
    const store = openStore()
    const first = openAgent({ path, steps: twoAnswers })
    const reached = deferred()
    let calls = 0
    const crashing = fetchOf(async (_input, init) => {
      calls += 1
      if (calls === 1)
        return Response.json(store.append(JSON.parse(String(init?.body)) as RemoteBatch))
      reached.resolve()
      return new Promise<Response>(() => {})
    })
    const dying = durableEventSink({
      url: 'http://app.test/events',
      streamId: 'trip',
      agent: first.agent,
      fetch: crashing,
      batchSize: 2,
      intervalMs: 0,
    })
    await first.agent.send('go')
    await first.agent.send('again')
    dying.push({ type: 'turn-end' })
    await reached.promise
    await first.runtime.close()

    const second = openAgent({ path })
    let failures = 2
    const flaky = fetchOf(async (input, init) => {
      if (failures > 0) {
        failures -= 1
        return new Response(null, { status: 500 })
      }
      return store.post(input, init)
    })
    const resumed = durableEventSink({
      url: 'http://app.test/events',
      streamId: 'trip',
      agent: second.agent,
      fetch: flaky,
      batchSize: 2,
      intervalMs: 0,
      retryDelayMs: 1,
      wait: async () => {},
    })
    try {
      await resumed.close()
      const stored = await uiMessagesOf(eventSource({ stored: store.rows }))
      const vm = await restoreChat({ agent: second.agent })
      expect(spokenOf(stored)).toEqual(spokenOf(vm.messages))
      expect(stored.length).toBeGreaterThan(0)
    } finally {
      await second.runtime.close()
      await rm(directory, { recursive: true, force: true })
    }
  })

  test('close returns after its timeout and reports what it could not send', async () => {
    const store = openStore()
    const { runtime, agent } = openAgent({ steps: [{ text: 'the only answer' }] })
    const refusing = fetchOf(async () => new Response(null, { status: 503 }))
    const sink = durableEventSink({
      url: 'http://app.test/events',
      streamId: 'trip',
      agent,
      fetch: refusing,
      intervalMs: 0,
      retryDelayMs: 1,
      wait: async () => {},
    })
    try {
      await agent.send('go')
      sink.push({ type: 'turn-end' })
      await sink.close({ timeoutMs: 0 })
      const rows = await agent.history()
      expect(sink.stats()).toMatchObject({ cursor: 0, pending: rows.length })
      expect(store.rows).toEqual([])
    } finally {
      await runtime.close()
    }
  })

  test('sends the durable rows and not the live copies of them', async () => {
    const store = openStore()
    const { runtime, agent } = openAgent({ steps: twoAnswers.slice(0, 1) })
    const sink = durableEventSink({
      url: 'http://app.test/events',
      streamId: 'trip',
      agent,
      fetch: store.post,
      intervalMs: 0,
    })
    try {
      await agent.send('go')
      const rows = await agent.history()
      for (const row of rows) sink.push(row as unknown as RemoteEvent)
      for (const row of rows) sink.push({ type: 'event', event: row } as unknown as RemoteEvent)
      sink.push({ type: 'turn-end' })
      await sink.close()
      expect(idsOf(store.rows)).toEqual(rows.map((row) => row.id))
      expect(store.rows.filter((row) => row.event.type === 'turn-end')).toHaveLength(1)
    } finally {
      await runtime.close()
    }
  })
})

describe('rows on the wire', () => {
  test('a batch row keeps the log id, and a row without one gets a batch position', () => {
    const rows = batchRowsOf({
      streamId: 'trip',
      epoch: 'e1',
      seq: 2,
      events: [{ type: 'user-said', id: 'evt-1' }, { type: 'chunk' }],
    })
    expect(rows.map((row) => row.id)).toEqual(['evt-1', 'e1:2:1'])
  })

  test('the hub drops a resent row instead of storing it twice', async () => {
    const hub = createEventHub()
    const row = { type: 'assistant-said', id: 'evt-7' }
    expect(hub.accept({ streamId: 'trip', epoch: 'a', seq: 0, events: [row] })).toBe('stored')
    expect(hub.accept({ streamId: 'trip', epoch: 'b', seq: 0, events: [row] })).toBe('duplicate')

    const read: unknown[] = []
    for await (const event of hub.subscribe({ streamId: 'trip', once: true })) read.push(event)
    expect(read).toEqual([row])
  })
})
