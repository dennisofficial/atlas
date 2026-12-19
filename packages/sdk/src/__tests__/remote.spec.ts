import { afterEach, describe, expect, test } from 'bun:test'

import type { AgentEvent } from '../events'
import { readUIMessageStream, type UIMessageChunk } from 'ai'

import { createEventHub } from '../remote/hub'
import { eventsHandler, remoteHandler } from '../remote/handlers'
import { httpEventSink } from '../remote/sink'
import { enqueueRemote, remoteEvents } from '../remote/client'
import { toUIMessageStream } from '../vercel/ui-stream'

const row = (args: { seq: number; text: string }): AgentEvent =>
  ({
    type: 'event',
    event: {
      type: 'assistant-said',
      parts: [{ type: 'text', text: args.text }],
      id: `evt-${String(args.seq)}`,
      seq: args.seq,
      threadId: 'thread-1',
      runId: 'run-1',
      parentRunId: undefined,
      depth: 0,
      at: '2026-12-19T00:00:00.000Z',
    },
  }) as unknown as AgentEvent

const turnEnd = { type: 'turn-end', outcome: { status: 'completed' } } as unknown as AgentEvent

type Server = { url: string; stop: () => void }

const serve = (options: Parameters<typeof remoteHandler>[0]): Server => {
  const server = Bun.serve({ port: 0, fetch: remoteHandler(options) })
  return { url: server.url.toString().replace(/\/$/, ''), stop: () => server.stop(true) }
}

const servers: Server[] = []

afterEach(() => {
  for (const server of servers.splice(0)) server.stop()
})

const queueOf = <T>(): { push: (value: T) => void; next: () => Promise<T>; size: () => number } => {
  const values: T[] = []
  const waiters: Array<(value: T) => void> = []
  return {
    push(value) {
      const waiter = waiters.shift()
      if (waiter !== undefined) waiter(value)
      else values.push(value)
    },
    next() {
      const value = values.shift()
      if (value !== undefined) return Promise.resolve(value)
      return new Promise<T>((resolve) => waiters.push(resolve))
    },
    size: () => values.length,
  }
}

const nextBatch = async (queue: {
  next: () => Promise<{ seq: number; events: unknown[]; dropped?: number }>
}) => await queue.next()

const collectUntilTurnEnd = async function* (events: AsyncIterable<{ type: string }>) {
  for await (const event of events) {
    yield event
    if (event.type === 'turn-end') return
  }
}

describe('httpEventSink', () => {
  test('posts ordered batches that the handler stores once', async () => {
    const batches = queueOf<{ seq: number; events: AgentEvent[] }>()

    const received = Bun.serve({
      port: 0,
      async fetch(request) {
        batches.push((await request.json()) as { seq: number; events: AgentEvent[] })
        return new Response(null, { status: 204 })
      },
    })
    const sink = httpEventSink({
      url: `http://127.0.0.1:${String(received.port)}/events`,
      streamId: 'thread-1',
      intervalMs: 1,
    })
    sink.push(row({ seq: 1, text: 'one' }))
    sink.push(row({ seq: 2, text: 'two' }))
    await sink.close()
    received.stop(true)

    const first = await nextBatch(batches)
    expect(first.seq).toBe(0)
    expect(first.events).toHaveLength(2)
    expect(sink.stats().batches).toBe(1)
  })

  test('a retry sends the same batch number once more', async () => {
    const seen: number[] = []
    let failures = 2
    const received = Bun.serve({
      port: 0,
      async fetch(request) {
        const body = (await request.json()) as { seq: number }
        seen.push(body.seq)
        if (failures > 0) {
          failures -= 1
          return new Response(null, { status: 503 })
        }
        return new Response(null, { status: 204 })
      },
    })
    const sink = httpEventSink({
      url: `http://127.0.0.1:${String(received.port)}/events`,
      streamId: 'thread-1',
      retries: 3,
      retryDelayMs: 1,
      intervalMs: 1,
    })
    sink.push(turnEnd)
    await sink.close()
    received.stop(true)

    expect(seen).toEqual([0, 0, 0])
    expect(sink.stats()).toMatchObject({ batches: 1, failed: 0, events: 1 })
  })

  test('bounds the buffer and counts what it drops', async () => {
    const sink = httpEventSink({
      url: 'http://127.0.0.1:1/events',
      streamId: 'thread-1',
      maxBufferBytes: 8,
      retries: 0,
      intervalMs: 1,
    })
    for (let index = 0; index < 20; index += 1) sink.push(row({ seq: index + 1, text: 'x' }))
    await sink.close()
    expect(sink.stats().dropped).toBeGreaterThan(0)
  })
})

describe('the handlers', () => {
  test('keeps the events of a restarted producer instead of dropping them as duplicates', () => {
    const hub = createEventHub()
    expect(
      hub.accept({
        streamId: 'thread-1',
        epoch: 'a',
        seq: 0,
        events: [row({ seq: 1, text: 'one' })],
      }),
    ).toBe('stored')
    expect(
      hub.accept({
        streamId: 'thread-1',
        epoch: 'b',
        seq: 0,
        events: [row({ seq: 2, text: 'two' })],
      }),
    ).toBe('stored')
    expect(hub.cursor('thread-1')).toBe(2)
  })

  test('drops a duplicate within one producer epoch', () => {
    const hub = createEventHub()
    const batch = { streamId: 'thread-1', epoch: 'a', seq: 3, events: [turnEnd] }
    expect(hub.accept(batch)).toBe('stored')
    expect(hub.accept(batch)).toBe('duplicate')
    expect(hub.cursor('thread-1')).toBe(1)
  })

  test('keeps every event a live reader has not read yet', async () => {
    const hub = createEventHub({ maxEventsPerStream: 2 })
    hub.accept({ streamId: 'thread-1', seq: 0, events: [row({ seq: 1, text: 'one' })] })
    const reader = hub.subscribe({ streamId: 'thread-1' })[Symbol.asyncIterator]()

    const seen = [(await reader.next()).value]
    hub.accept({
      streamId: 'thread-1',
      seq: 1,
      events: [row({ seq: 2, text: 'two' })],
    })
    hub.accept({
      streamId: 'thread-1',
      seq: 2,
      events: [row({ seq: 3, text: 'three' })],
    })
    hub.accept({ streamId: 'thread-1', seq: 3, events: [row({ seq: 4, text: 'four' })] })

    for (let index = 0; index < 2; index += 1) seen.push((await reader.next()).value)
    await reader.return?.(undefined)

    expect(JSON.stringify(seen)).toContain('two')
    expect(JSON.stringify(seen)).toContain('three')
  })

  test('fails a reader that falls past the hard retention cap', async () => {
    const hub = createEventHub({ maxEventsPerStream: 2, maxRetainedEvents: 4 })
    hub.accept({ streamId: 'thread-1', seq: 0, events: [row({ seq: 1, text: 'one' })] })
    const reader = hub.subscribe({ streamId: 'thread-1' })[Symbol.asyncIterator]()
    const first = await reader.next()

    for (let index = 2; index <= 12; index += 1)
      hub.accept({
        streamId: 'thread-1',
        seq: index,
        events: [row({ seq: index, text: `event ${String(index)}` })],
      })

    expect(JSON.stringify(first.value)).toContain('one')
    const lagged = await reader.next()
    expect(lagged.value).toMatchObject({ type: 'stream-error' })
    const ended = await reader.next()
    expect(ended.done).toBe(true)
  })

  test('bounds what a stream keeps and moves its cursor past the dropped events', async () => {
    const hub = createEventHub({ maxEventsPerStream: 2 })
    hub.accept({
      streamId: 'thread-1',
      seq: 0,
      events: [row({ seq: 1, text: 'one' }), row({ seq: 2, text: 'two' }), turnEnd],
    })

    expect(hub.cursor('thread-1')).toBe(3)
    const kept: string[] = []
    for await (const event of hub.subscribe({ streamId: 'thread-1', after: 0, once: true })) {
      kept.push(JSON.stringify(event))
    }
    expect(kept).toHaveLength(2)
    expect(kept.join('')).not.toContain('one')
  })

  test('drops the least recently used stream past its bound', () => {
    const hub = createEventHub({ maxStreams: 1 })
    hub.accept({ streamId: 'thread-1', seq: 0, events: [turnEnd] })
    hub.accept({ streamId: 'thread-2', seq: 0, events: [turnEnd] })

    expect(hub.cursor('thread-1')).toBe(0)
    expect(hub.cursor('thread-2')).toBe(1)
  })

  test('forgets a stream once its reader has gone', async () => {
    const hub = createEventHub()
    hub.accept({ streamId: 'thread-1', seq: 0, events: [turnEnd] })
    const controller = new AbortController()
    const reading = (async () => {
      for await (const event of hub.subscribe({
        streamId: 'thread-1',
        signal: controller.signal,
      })) {
        if (event.type === 'turn-end') return
      }
    })()
    await reading
    controller.abort()
    hub.release('thread-1')

    expect(hub.cursor('thread-1')).toBe(0)
  })

  test('refuses a request without the bearer token', async () => {
    const hub = createEventHub()
    const server = serve({ hub, agentFor: () => undefined, token: 'secret' })
    servers.push(server)

    const batch = JSON.stringify({ streamId: 'thread-1', seq: 0, events: [] })
    const denied = await fetch(`${server.url}/events`, { method: 'POST', body: batch })
    const allowed = await fetch(`${server.url}/events`, {
      method: 'POST',
      headers: { authorization: 'Bearer secret' },
      body: batch,
    })
    expect(denied.status).toBe(401)
    expect(allowed.status).toBe(200)
  })

  test('stores a batch once, however many times it arrives', async () => {
    const hub = createEventHub()
    const server = serve({ hub, agentFor: () => undefined })
    servers.push(server)
    const batch = { streamId: 'thread-1', seq: 0, events: [row({ seq: 1, text: 'one' })] }

    const first = (await (
      await fetch(`${server.url}/events`, { method: 'POST', body: JSON.stringify(batch) })
    ).json()) as { stored: boolean; events: number }
    const again = (await (
      await fetch(`${server.url}/events`, { method: 'POST', body: JSON.stringify(batch) })
    ).json()) as { stored: boolean; events: number }

    expect(first).toEqual({ stored: true, events: 1 })
    expect(again).toEqual({ stored: false, events: 1 })
  })

  test('releases a stream when the SSE reader cancels', async () => {
    const hub = createEventHub()
    hub.accept({ streamId: 'thread-1', seq: 0, events: [row({ seq: 1, text: 'one' })] })
    const response = await eventsHandler({
      hub,
      agentFor: () => undefined,
      heartbeatMs: 60_000,
    })(new Request('http://localhost/events?stream=thread-1'))
    const body = response.body
    if (body === null) throw new Error('the SSE response has no body')
    const reader = body.getReader()
    await reader.read()
    await new Promise((resolve) => setTimeout(resolve, 5))
    await reader.cancel()
    hub.release('thread-1')

    expect(hub.cursor('thread-1')).toBe(0)
  })

  test('answers 404 for an unknown path and 400 for a bad batch', async () => {
    const hub = createEventHub()
    const server = serve({ hub, agentFor: () => undefined })
    servers.push(server)

    expect((await fetch(`${server.url}/nope`)).status).toBe(404)
    expect(
      (await fetch(`${server.url}/events`, { method: 'POST', body: JSON.stringify({}) })).status,
    ).toBe(400)
  })

  test('posts a message into the live run and honours the idempotency key', async () => {
    const hub = createEventHub()
    const calls: Array<{ text: string; key: string | undefined }> = []
    const agent = {
      enqueue: async (text: string, options?: { idempotencyKey?: string | undefined }) => {
        calls.push({ text, key: options?.idempotencyKey })
        return 1
      },
    }
    const server = serve({
      hub,
      agentFor: (streamId) => (streamId === 'thread-1' ? agent : undefined),
    })
    servers.push(server)

    const result = await enqueueRemote({
      url: `${server.url}/enqueue`,
      streamId: 'thread-1',
      text: 'stop that',
      idempotencyKey: 'm-1',
    })
    const missing = await fetch(`${server.url}/enqueue`, {
      method: 'POST',
      body: JSON.stringify({ streamId: 'thread-2', text: 'hi' }),
    })

    expect(result).toEqual({ accepted: true, pending: 1 })
    expect(calls).toEqual([{ text: 'stop that', key: 'm-1' }])
    expect(missing.status).toBe(404)
  })

  test('re-exposes stored events as a stream the UI mapper reads', async () => {
    const hub = createEventHub()
    const server = serve({ hub, agentFor: () => undefined })
    servers.push(server)
    hub.accept({
      streamId: 'thread-1',
      seq: 0,
      events: [row({ seq: 1, text: 'from remote' }), turnEnd],
    })

    const controller = new AbortController()
    const events = remoteEvents({
      url: `${server.url}/events`,
      streamId: 'thread-1',
      signal: controller.signal,
    })
    const messages: string[] = []
    for await (const message of readUIMessageStream({
      stream: toUIMessageStream(collectUntilTurnEnd(events)) as ReadableStream<UIMessageChunk>,
    })) {
      messages.push(
        message.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join(''),
      )
    }
    controller.abort()

    expect(messages.at(-1)).toBe('from remote')
  })
})
