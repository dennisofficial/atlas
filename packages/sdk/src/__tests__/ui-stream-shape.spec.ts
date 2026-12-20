import { describe, expect, test } from 'bun:test'

import { readUIMessageStream, type UIMessageChunk } from 'ai'

import { restoreChat, type Agent } from '../index'
import type { ChatMessage } from '../vercel/chat-types'
import { uiMessagesOf } from '../vercel/messages'
import { toUIMessageStream } from '../vercel/ui-stream'
import { askOnce, withChat, writeTool } from './chat-fixture'

const chunksOf = async (stream: ReadableStream<UIMessageChunk>): Promise<UIMessageChunk[]> => {
  const chunks: UIMessageChunk[] = []
  for await (const chunk of stream) chunks.push(chunk)
  return chunks
}

const collect = async (stream: ReadableStream<UIMessageChunk>): Promise<ChatMessage[]> => {
  const latest = new Map<string, ChatMessage>()
  for await (const update of readUIMessageStream<ChatMessage>({ stream }))
    latest.set(update.id, update)
  return [...latest.values()]
}

const rowsOf = async (agent: Agent): Promise<readonly { type: string }[]> =>
  (await agent.snapshot?.())?.rows ?? []

const wireRows = (rows: readonly unknown[]): { type: string }[] =>
  rows.map((row) => JSON.parse(JSON.stringify(row)) as { type: string })

const iterableOf = (items: readonly { type: string }[]) =>
  (async function* () {
    for (const item of items) yield item
  })()

const plain = (value: unknown): unknown => JSON.parse(JSON.stringify(value ?? null)) as unknown

describe('the order of a streamed row', () => {
  test('starts the message before the tool chunks of that run', async () => {
    await withChat(async (chat) => {
      const agent = chat.agent({ steps: [...askOnce, { text: 'written' }], tools: writeTool([]) })
      await agent.send('write a.txt')
      const rows = wireRows(await rowsOf(agent))

      const chunks = await chunksOf(toUIMessageStream(iterableOf(rows)))
      const firstTool = chunks.findIndex((chunk) => chunk.type === 'tool-input-available')
      const start = chunks.findIndex((chunk) => chunk.type === 'start')

      expect(start).toBeGreaterThanOrEqual(0)
      expect(start).toBeLessThan(firstTool)
    })
  })

  test('gives every tool card the id of the message that follows it', async () => {
    await withChat(async (chat) => {
      const agent = chat.agent({ steps: [...askOnce, { text: 'written' }], tools: writeTool([]) })
      await agent.send('write a.txt')
      await agent.respondToApproval({ callId: 'c1', approved: true })
      const rows = wireRows(await rowsOf(agent))

      const messages = await collect(toUIMessageStream(iterableOf(rows)))
      const withTools = messages.filter((message) =>
        message.parts.some((part) => part.type === 'dynamic-tool'),
      )

      expect(messages.every((message) => message.id !== '')).toBe(true)
      expect(withTools.every((message) => message.id !== '')).toBe(true)
    })
  })
})

describe('the shape of a stream source', () => {
  test('refuses an array of live events by name', async () => {
    const array = [{ type: 'turn-end', outcome: { status: 'completed', runId: 'r' } }]

    expect(() => toUIMessageStream(array as never)).toThrow(/stored rows/)
    await expect(uiMessagesOf(array as never)).rejects.toThrow(/stored rows/)
  })

  test('names the item type it cannot read', async () => {
    const array = [{ type: 'assistant-said', parts: [] }]

    expect(() => toUIMessageStream(array as never)).toThrow(/assistant-said/)
  })

  test('an empty array is still an empty thread', async () => {
    expect(await chunksOf(toUIMessageStream([]))).toEqual([{ type: 'finish' }])
  })

  test('accepts stored rows wrapped as events in a stream and in an array', async () => {
    await withChat(async (chat) => {
      const agent = chat.agent({ steps: [{ text: 'Hi.' }] })
      await agent.send('hello')
      const wrapped = (await rowsOf(agent)).map((row) => ({ type: 'event', event: row }))

      expect(await collect(toUIMessageStream(iterableOf(wrapped)))).toHaveLength(1)
      expect(await collect(toUIMessageStream(wrapped as never))).toHaveLength(1)
    })
  })
})

describe('a replayed step boundary', () => {
  test('carries the step start restoreChat puts before a pending approval', async () => {
    await withChat(async (chat) => {
      const agent = chat.agent({ steps: askOnce, tools: writeTool([]) })
      await agent.send('write a.txt')
      const options = { includeToolInputs: true, includeToolResults: true }
      const restored = await restoreChat({ agent, ...options })
      const streamed = await collect(
        toUIMessageStream(wireRows(await rowsOf(agent)) as never, options),
      )

      expect(plain(streamed.at(-1)?.parts)).toEqual(plain(restored.messages.at(-1)?.parts))
    })
  })
})
