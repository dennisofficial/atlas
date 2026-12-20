import { afterEach, describe, expect, test } from 'bun:test'
import { readUIMessageStream } from 'ai'

import type { AgentEvent } from '../events'
import type { RemoteEvent } from '../remote/types'
import type { AppendResult } from '../remote/server'
import { eventBatchHandler } from '../remote/server'
import { eventSource } from '../remote/source'
import { httpEventSink } from '../remote/sink'
import type { ChatMessage } from '../vercel/chat-types'
import { toUIMessageStream, type UiStreamSource } from '../vercel/ui-stream'
import { uiMessagesOf } from '../index'
import { withChat } from './chat-fixture'

type RemoteStoredEvent = { cursor: number; event: RemoteEvent }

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

const appendStore = () => {
  const keys = new Set<string>()
  const events: RemoteStoredEvent[] = []
  let cursor = 0
  const append = (batch: {
    streamId: string
    epoch?: string | undefined
    seq: number
    events: readonly RemoteEvent[]
  }): AppendResult => {
    const key = `${batch.streamId}:${batch.epoch ?? ''}:${String(batch.seq)}`
    if (keys.has(key)) return 'duplicate'
    keys.add(key)
    for (const event of batch.events) events.push({ cursor: (cursor += 1), event })
    return { stored: true, cursor }
  }
  return { append, events: () => events }
}

const asyncIterableOf = async function* (events: readonly AgentEvent[]) {
  yield* events
}

const messagesOf = async (source: UiStreamSource): Promise<ChatMessage[]> => {
  const latest = new Map<string, ChatMessage>()
  const order: string[] = []
  for await (const update of readUIMessageStream<ChatMessage>({
    stream: toUIMessageStream(source),
  })) {
    if (!latest.has(update.id)) order.push(update.id)
    latest.set(update.id, update)
  }
  return order.flatMap((id) => {
    const message = latest.get(id)
    return message === undefined ? [] : [message]
  })
}

describe('a sandboxed agent, its stored events and its reader', () => {
  test('two stored turns replay as the messages the live stream produced', async () => {
    await withChat(async (chat) => {
      const store = appendStore()
      const server = serve(eventBatchHandler({ append: store.append }))
      const agent = chat.agent({
        steps: [{ text: 'the first answer' }, { text: 'the second answer' }],
      })
      const sink = httpEventSink({ url: server.url, streamId: 'thread-1', intervalMs: 1 })
      const recorded: AgentEvent[] = []
      const pump = (async () => {
        let ended = 0
        for await (const event of agent.events()) {
          recorded.push(event)
          sink.push(event)
          if (event.type !== 'turn-end') continue
          ended += 1
          if (ended === 2) return
        }
      })()

      await agent.send('go')
      await agent.send('again')
      await pump
      await sink.close()

      const live = await messagesOf(asyncIterableOf(recorded))
      const streamed = await messagesOf(eventSource({ stored: store.events() }))
      const restored = await uiMessagesOf(eventSource({ stored: store.events() }))

      expect(streamed).toEqual(live)
      expect(restored.filter((message) => message.role === 'user')).toHaveLength(2)
      expect(restored.filter((message) => message.role === 'assistant')).toHaveLength(2)
      expect(
        restored
          .filter((message) => message.role === 'assistant')
          .flatMap((message) =>
            message.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])),
          ),
      ).toEqual(['the first answer', 'the second answer'])
    })
  })
})
