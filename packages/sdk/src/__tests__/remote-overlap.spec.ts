import { describe, expect, test } from 'bun:test'

import { uiMessagesOf } from '../index'
import type { AgentEvent } from '../events'
import type { RemoteEvent } from '../remote/types'
import { eventSource } from '../remote/source'
import type { ChatMessage } from '../vercel/chat-types'
import { withChat, type Chat } from './chat-fixture'

type RemoteStoredEvent = { cursor: number; event: RemoteEvent }

const asyncIterableOf = async function* (events: readonly RemoteStoredEvent[]) {
  yield* events
}

const textsOf = (messages: readonly ChatMessage[]): string[] =>
  messages.flatMap((message) =>
    message.parts.flatMap((part) =>
      part.type === 'text' && part.text !== undefined ? [part.text] : [],
    ),
  )

const storedOf = (events: readonly AgentEvent[]): RemoteStoredEvent[] =>
  events.map((event, index) => ({ cursor: index + 1, event: event as RemoteEvent }))

const recordOneTurn = async (chat: Chat) => {
  const agent = chat.agent({ steps: [{ text: 'hello', streamMs: 5 }] })
  const recorded: AgentEvent[] = []
  const pump = (async () => {
    for await (const event of agent.events()) {
      recorded.push(event)
      if (event.type === 'turn-end') return
    }
  })()
  await agent.send('go')
  await pump
  return recorded
}

describe('a stored replay with a live tail', () => {
  test('drops the overlapping delta instead of repeating the text', async () => {
    await withChat(async (chat) => {
      const recorded = await recordOneTurn(chat)
      const delta = recorded.findIndex(
        (event) => event.type === 'chunk' && event.chunk.type === 'text-delta',
      )
      expect(delta).toBeGreaterThan(0)
      const split = delta + 1
      const stored = storedOf(recorded.slice(0, split))
      const live = recorded
        .slice(split - 1)
        .map((event, index) => ({ cursor: split + index, event: event as RemoteEvent }))

      const messages = await uiMessagesOf(
        eventSource({ stored, live: () => asyncIterableOf(live) }),
      )

      expect(textsOf(messages)).toEqual(['go', 'hello'])
    })
  })

  test('orders a two-epoch replay by the ingestion cursor, not the random epoch', async () => {
    await withChat(async (chat) => {
      const agent = chat.agent({
        steps: [{ text: 'the first answer' }, { text: 'the second answer' }],
      })
      const recorded: AgentEvent[] = []
      const pump = (async () => {
        let ended = 0
        for await (const event of agent.events()) {
          recorded.push(event)
          if (event.type !== 'turn-end') continue
          ended += 1
          if (ended === 2) return
        }
      })()
      await agent.send('go')
      await agent.send('again')
      await pump

      const firstEnd = recorded.findIndex((event) => event.type === 'turn-end') + 1
      const rows = recorded.map((event, index) => ({
        epoch: index < firstEnd ? 'f0-restarted' : '00-original',
        cursor: index + 1,
        event: event as RemoteEvent,
      }))
      const byEpoch = [...rows].sort((left, right) => left.epoch.localeCompare(right.epoch))
      expect(byEpoch[0]?.epoch).toBe('00-original')

      const stored = [...rows]
        .sort((left, right) => left.cursor - right.cursor)
        .map(({ cursor, event }) => ({ cursor, event }))
      const messages = await uiMessagesOf(eventSource({ stored }))

      expect(textsOf(messages)).toEqual(['go', 'the first answer', 'again', 'the second answer'])
    })
  })
})
