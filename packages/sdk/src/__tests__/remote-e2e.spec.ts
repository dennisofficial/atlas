import { afterEach, describe, expect, test } from 'bun:test'
import { readUIMessageStream, type UIMessageChunk } from 'ai'

import type { AgentEvent } from '../events'
import { createEventHub } from '../remote/hub'
import { remoteHandler } from '../remote/handlers'
import { httpEventSink } from '../remote/sink'
import { remoteEvents } from '../remote/client'
import { toUIMessageStream } from '../vercel/ui-stream'
import { withChat } from './chat-fixture'

const turnEnd = { type: 'turn-end', outcome: { status: 'completed' } } as unknown as AgentEvent

const servers: Array<{ stop: () => void }> = []

afterEach(() => {
  for (const server of servers.splice(0)) server.stop()
})

const serve = (options: Parameters<typeof remoteHandler>[0]) => {
  const server = Bun.serve({ port: 0, fetch: remoteHandler(options) })
  const handle = { url: server.url.toString().replace(/\/$/, ''), stop: () => server.stop(true) }
  servers.push(handle)
  return handle
}

const saidIdOf = (event: { type: string }): string | undefined => {
  if (event.type !== 'event') return undefined
  const inner = (event as { event?: { type?: string; id?: string } }).event
  return inner?.type === 'assistant-said' ? inner.id : undefined
}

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

const collectUntilTurnEnd = async function* (events: AsyncIterable<{ type: string }>) {
  for await (const event of events) {
    yield event
    if (event.type === 'turn-end') return
  }
}

describe('a worker agent and a page, end to end', () => {
  test('the page follows a live run through the sink and the hub', async () => {
    await withChat(async (chat) => {
      const hub = createEventHub()
      const server = serve({ hub, agentFor: () => undefined })
      const agent = chat.agent({ steps: [{ text: 'Hello from the worker.' }] })
      const sink = httpEventSink({
        url: `${server.url}/events`,
        streamId: 'thread-1',
        intervalMs: 1,
      })
      const stream = toUIMessageStream(
        collectUntilTurnEnd(remoteEvents({ url: `${server.url}/events`, streamId: 'thread-1' })),
      )
      const collected = (async () => {
        const texts: string[] = []
        for await (const message of readUIMessageStream({
          stream: stream as ReadableStream<UIMessageChunk>,
        })) {
          texts.push(
            message.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join(''),
          )
        }
        return texts.at(-1) ?? ''
      })()

      const pump = (async () => {
        for await (const event of agent.events()) {
          sink.push(event)
          if (event.type === 'turn-end') break
        }
      })()
      await agent.send('go')
      await pump
      await sink.close()

      expect(await collected).toContain('Hello from the worker.')
      hub.close()
    })
  })

  test('after skips what the page already has', async () => {
    const hub = createEventHub()
    const server = serve({ hub, agentFor: () => undefined })
    hub.accept({
      streamId: 'thread-1',
      seq: 0,
      events: [row({ seq: 1, text: 'first' }), row({ seq: 2, text: 'second' }), turnEnd],
    })
    const controller = new AbortController()
    const events = remoteEvents({
      url: `${server.url}/events`,
      streamId: 'thread-1',
      after: 1,
      signal: controller.signal,
    })
    const texts: string[] = []
    for await (const event of events) {
      const id = saidIdOf(event)
      if (id !== undefined) texts.push(id)
      if (event.type === 'turn-end') break
    }
    controller.abort()
    expect(texts).toEqual(['evt-2'])
  })
})
