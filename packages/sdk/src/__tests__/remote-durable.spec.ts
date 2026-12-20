import { afterEach, describe, expect, test } from 'bun:test'
import { ELane } from '@dltech/atlas-core'
import { ScriptedModel } from '@dltech/atlas-agent/testing'

import { createAgent, sqliteRuntime } from '../index'
import { eventBatchHandler, inboxHandler, type InboxMessage } from '../remote/server'
import { pullInbox } from '../remote/inbox'
import type { RemoteBatch } from '../remote/types'
import { withChat } from './chat-fixture'

const batch = { streamId: 'thread-1', epoch: 'e1', seq: 0, events: [{ type: 'turn-end' }] }

const post = (url: string, body: unknown): Request =>
  new Request(url, { method: 'POST', body: JSON.stringify(body) })

describe('the durable handlers', () => {
  test('stores one batch and answers a duplicate without storing twice', async () => {
    const seen: RemoteBatch[] = []
    const keys = new Set<string>()
    const handler = eventBatchHandler({
      append: (incoming) => {
        const key = `${incoming.streamId}:${incoming.epoch ?? ''}:${String(incoming.seq)}`
        if (keys.has(key)) return 'duplicate'
        keys.add(key)
        seen.push(incoming)
        return 'stored'
      },
    })

    const first = await handler(post('http://app.test/events', batch))
    const again = await handler(post('http://app.test/events', batch))

    expect(await first.json()).toEqual({ stored: true })
    expect(await again.json()).toEqual({ stored: false, duplicate: true })
    expect(seen).toEqual([batch])
  })

  test('refuses a wrong token, a bad body and the wrong method', async () => {
    const handler = eventBatchHandler({ token: 'secret', append: () => 'stored' })

    expect((await handler(post('http://app.test/events', batch))).status).toBe(401)
    expect(
      (
        await handler(
          new Request('http://app.test/events', {
            method: 'POST',
            headers: { authorization: 'Bearer secret' },
            body: '{}',
          }),
        )
      ).status,
    ).toBe(400)
    expect(
      (
        await handler(
          new Request('http://app.test/events', {
            headers: { authorization: 'Bearer secret' },
          }),
        )
      ).status,
    ).toBe(405)
  })

  test('serves the waiting messages and acks what the sandbox accepted', async () => {
    const waiting: InboxMessage[] = [
      { id: 'm-1', text: 'look at the logs', lane: ELane.Operator, from: 'staff' },
    ]
    const acked: Array<{ streamId: string; ids: readonly string[] }> = []
    const handler = inboxHandler({
      pending: (streamId) => (streamId === 'thread-1' ? waiting : []),
      ack: (args) => {
        acked.push(args)
        return args.ids.length
      },
    })

    const listed = await handler(new Request('http://app.test/inbox?stream=thread-1'))
    const missing = await handler(new Request('http://app.test/inbox'))
    const accept = await handler(
      post('http://app.test/inbox', { streamId: 'thread-1', ids: ['m-1'] }),
    )
    const bad = await handler(post('http://app.test/inbox', { streamId: 'thread-1', ids: [1] }))

    expect(await listed.json()).toEqual({ messages: waiting })
    expect(missing.status).toBe(400)
    expect(await accept.json()).toEqual({ acked: 1 })
    expect(bad.status).toBe(400)
    expect(acked).toEqual([{ streamId: 'thread-1', ids: ['m-1'] }])
  })
})

const servers: Array<{ url: string; stop: () => void }> = []

afterEach(() => {
  for (const server of servers.splice(0)) server.stop()
})

const serve = (handler: (request: Request) => Promise<Response>) => {
  const server = Bun.serve({ port: 0, fetch: handler })
  const entry = { url: server.url.toString().replace(/\/$/, ''), stop: () => server.stop(true) }
  servers.push(entry)
  return entry
}

describe('pullInbox', () => {
  test('enqueues one message once, even when the first ack fails', async () => {
    await withChat(async (chat) => {
      const waiting = new Map<string, InboxMessage>([
        ['m-1', { id: 'm-1', text: 'ship it', lane: ELane.Operator, from: 'staff' }],
      ])
      let failAck = true
      const inner = inboxHandler({
        pending: () => [...waiting.values()],
        ack: ({ ids }) => {
          for (const id of ids) waiting.delete(id)
          return ids.length
        },
      })
      const server = serve(async (request) => {
        if (failAck && request.method === 'POST') {
          failAck = false
          return new Response(null, { status: 500 })
        }
        return inner(request)
      })
      const agent = chat.agent({ steps: [] })

      const first = await pullInbox({ url: server.url, streamId: 'thread-1', agent })
      const second = await pullInbox({ url: server.url, streamId: 'thread-1', agent })
      const third = await pullInbox({ url: server.url, streamId: 'thread-1', agent })

      expect(first).toEqual({ enqueued: 1, pending: 1 })
      expect(second).toEqual({ enqueued: 1, pending: 1 })
      expect(third).toEqual({ enqueued: 0, pending: 1 })
      expect((await agent.status()).pendingInputs).toBe(1)
    })
  })

  test('carries the lane and the sender into the inbox row', async () => {
    const calls: Array<{ input: unknown; key: string | undefined }> = []
    const server = serve(
      inboxHandler({
        pending: () => [{ id: 'm-9', text: 'rebase it', lane: ELane.Agent, from: 'review-bot' }],
        ack: ({ ids }) => ids.length,
      }),
    )
    const agent = {
      enqueue: async (input: unknown, options?: { idempotencyKey?: string | undefined }) => {
        calls.push({ input, key: options?.idempotencyKey })
        return 1
      },
    }

    await pullInbox({ url: server.url, streamId: 'thread-1', agent })

    expect(calls).toEqual([
      {
        input: { text: 'rebase it', requestId: 'm-9', lane: ELane.Agent, from: 'review-bot' },
        key: 'm-9',
      },
    ])
  })

  test('pulls into the durable runtime the sandbox example builds', async () => {
    const runtime = sqliteRuntime(':memory:')
    const agent = createAgent({
      model: new ScriptedModel([]),
      runtime,
      threadId: 'trip',
      analytics: false,
    })
    const waiting: InboxMessage[] = [{ id: 'message-1', text: 'Make the last day a day trip.' }]
    const server = serve(
      inboxHandler({
        pending: () => waiting,
        ack: ({ ids }) => ids.length,
      }),
    )

    try {
      const pulled = await pullInbox({ url: server.url, streamId: 'trip', agent })

      expect(pulled).toEqual({ enqueued: 1, pending: 1 })
      expect((await agent.status()).pendingInputs).toBe(1)
    } finally {
      await runtime.close()
    }
  })
})
