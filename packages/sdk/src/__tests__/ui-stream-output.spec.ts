import { describe, expect, test } from 'bun:test'

import { readUIMessageStream, type UIMessageChunk } from 'ai'
import { z } from 'zod'

import { restoreChat, type Agent } from '../index'
import type { ChatMessage } from '../vercel/chat-types'
import { toUIMessageStream } from '../vercel/ui-stream'
import { withChat, type Chat } from './chat-fixture'

type Chunk = UIMessageChunk & { messageMetadata?: unknown; toolName?: string }

const output = z.object({ category: z.enum(['billing', 'support']) })

const chunksOf = async (stream: ReadableStream<UIMessageChunk>): Promise<Chunk[]> => {
  const chunks: Chunk[] = []
  for await (const chunk of stream) chunks.push(chunk as Chunk)
  return chunks
}

const collect = async (stream: ReadableStream<UIMessageChunk>): Promise<ChatMessage[]> => {
  const latest = new Map<string, ChatMessage>()
  for await (const update of readUIMessageStream<ChatMessage>({ stream }))
    latest.set(update.id, update)
  return [...latest.values()]
}

const names = (chunks: readonly Chunk[]): string[] =>
  chunks.flatMap((chunk) => (chunk.toolName === undefined ? [] : [chunk.toolName]))

const partNames = (messages: readonly ChatMessage[]): string[] =>
  messages.flatMap((message) => message.parts.map((part) => part.type))

const outputsOf = (messages: readonly ChatMessage[]): unknown[] =>
  messages.flatMap((message) =>
    message.metadata?.output === undefined ? [] : [message.metadata.output],
  )

const rowsOf = async (agent: Agent): Promise<readonly never[]> =>
  ((await agent.snapshot?.())?.rows ?? []) as readonly never[]

const liveOf = (agent: Agent): AsyncIterable<{ type: string }> =>
  (async function* () {
    for await (const event of agent.events()) {
      yield event
      if (event.type === 'turn-end') return
    }
  })()

const classify = async (chat: Chat, steps: Parameters<Chat['agent']>[0]['steps']) => {
  const agent = chat.agent({ steps, output })
  const live = chunksOf(toUIMessageStream(liveOf(agent), { includeToolInputs: true }))
  const liveMessages = collect(toUIMessageStream(liveOf(agent), { includeToolInputs: true }))
  await agent.send('classify')
  return { agent, live: await live, liveMessages: await liveMessages }
}

const answered = [
  { calls: [{ callId: 'c1', name: 'final_answer', input: { category: 'billing' } }] },
]

describe('a typed result in the UI stream', () => {
  test('never draws the finish call as a tool part', async () => {
    await withChat(async (chat) => {
      const { live } = await classify(chat, answered)

      expect(names(live)).toEqual([])
      expect(live.some((chunk) => chunk.type === 'tool-input-available')).toBe(false)
    })
  })

  test('ends the live stream with a finish', async () => {
    await withChat(async (chat) => {
      const { live } = await classify(chat, answered)

      expect(live.at(-1)?.type).toBe('finish')
      expect(live.filter((chunk) => chunk.type === 'finish')).toHaveLength(1)
    })
  })

  test('carries the result as the message metadata', async () => {
    await withChat(async (chat) => {
      const { agent, liveMessages } = await classify(chat, answered)
      const streamed = await collect(toUIMessageStream(await rowsOf(agent)))
      const restored = await restoreChat({ agent })

      expect(outputsOf(liveMessages)).toEqual([{ category: 'billing' }])
      expect(outputsOf(streamed)).toEqual([{ category: 'billing' }])
      expect(outputsOf(restored.messages)).toEqual([{ category: 'billing' }])
    })
  })

  test('a live stream and a replay agree on parts', async () => {
    await withChat(async (chat) => {
      const { agent, liveMessages } = await classify(chat, answered)
      const replay = await chunksOf(toUIMessageStream(await rowsOf(agent)))
      const replayMessages = await collect(toUIMessageStream(await rowsOf(agent)))

      expect(partNames(liveMessages)).toEqual(partNames(replayMessages))
      expect(replay.some((chunk) => chunk.type === 'tool-input-available')).toBe(false)
      expect(names(replay)).toEqual([])
    })
  })

  test('keeps the text the turn wrote before the finish call', async () => {
    await withChat(async (chat) => {
      const { agent } = await classify(chat, [
        { text: 'Checking the invoice.' },
        { calls: [{ callId: 'c2', name: 'final_answer', input: { category: 'support' } }] },
      ])
      const restored = await restoreChat({ agent })
      const assistant = restored.messages.filter((message) => message.role === 'assistant')

      expect(partNames(assistant)).toEqual(['text'])
      expect(assistant[0]?.metadata?.output).toEqual({ category: 'support' })
    })
  })
})
