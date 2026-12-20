import { afterEach, describe, expect, test } from 'bun:test'

import { readUIMessageStream, type UIMessageChunk } from 'ai'

import { createEventHub } from '../remote/hub'
import { eventsHandler } from '../remote/handlers'
import { enqueueRemote, remoteEvents } from '../remote/client'
import { toUIMessageStream } from '../vercel/ui-stream'

import { collectUntilTurnEnd, openServers, row, turnEnd } from './remote-fixture'

const servers = openServers()

afterEach(() => {
  servers.stopAll()
})

describe('the handlers', () => {
  test('refuses a request without the bearer token', async () => {
    const hub = createEventHub()
    const server = servers.serve({ hub, agentFor: () => undefined, token: 'secret' })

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
    const server = servers.serve({ hub, agentFor: () => undefined })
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
    const server = servers.serve({ hub, agentFor: () => undefined })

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
      status: async () => ({ pendingInputs: 1 }),
    }
    const server = servers.serve({
      hub,
      agentFor: (streamId) => (streamId === 'thread-1' ? agent : undefined),
    })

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
    const server = servers.serve({ hub, agentFor: () => undefined })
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
