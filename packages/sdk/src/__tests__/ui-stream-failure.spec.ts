import { describe, expect, test } from 'bun:test'

import { readUIMessageStream, type UIMessageChunk } from 'ai'
import { MockLanguageModelV4, simulateReadableStream } from 'ai/test'

import { createAgent, EAgentStatus, redactValues, restoreChat, type Agent } from '../index'
import type { ChatMessage } from '../vercel/chat-types'
import { toUIMessageStream, uiMessageStreamResponse } from '../vercel/ui-stream'
import { withChat } from './chat-fixture'

type Chunk = UIMessageChunk & { errorText?: string }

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

const failedSend = async (agent: Agent): Promise<unknown> => {
  try {
    return await agent.send('hi')
  } catch (error) {
    return { threw: String(error) }
  }
}

const errorsOf = (chunks: readonly Chunk[]): string[] =>
  chunks.flatMap((chunk) => (chunk.type === 'error' ? [chunk.errorText ?? ''] : []))

describe('a failed turn in the UI stream', () => {
  test('ends the stream with one error chunk and a finish', async () => {
    await withChat(async (chat) => {
      const agent = chat.agent({ steps: [{ throws: new Error('429 rate limited') }] })
      const stream = toUIMessageStream(liveEventsOf(agent))
      const collected = chunksOf(stream)
      await failedSend(agent)
      const chunks = await collected

      expect(chunks.map((chunk) => chunk.type)).toEqual(['start', 'error', 'finish'])
      expect(errorsOf(chunks).join('')).toContain('429 rate limited')
      expect(chunks.at(-1)?.type).toBe('finish')
    })
  })

  test('sends the error after the text the turn did write', async () => {
    const agent = createAgent({
      model: new MockLanguageModelV4({
        doStream: async () => ({
          stream: simulateReadableStream({
            chunks: [
              { type: 'stream-start' as const, warnings: [] },
              { type: 'text-start' as const, id: 't1' },
              { type: 'text-delta' as const, id: 't1', delta: 'Starting work.' },
              { type: 'error' as const, error: new Error('rate limited') },
            ],
          }),
        }),
      }),
      analytics: false,
    })
    const collected = chunksOf(toUIMessageStream(liveEventsOf(agent)))
    await failedSend(agent)
    const chunks = await collected
    const text = chunks.flatMap((chunk) => (chunk.type === 'text-delta' ? [chunk.delta] : []))

    expect(text.join('')).toBe('Starting work.')
    expect(errorsOf(chunks).join('')).toContain('rate limited')
    expect(chunks.filter((chunk) => chunk.type === 'error')).toHaveLength(1)
    expect(chunks.filter((chunk) => chunk.type === 'finish')).toHaveLength(1)
    expect(chunks.map((chunk) => chunk.type).at(-1)).toBe('finish')
  })

  test('renders the error, not an empty body, as a response', async () => {
    await withChat(async (chat) => {
      const agent = chat.agent({ steps: [{ throws: new Error('provider exploded') }] })
      const response = uiMessageStreamResponse(liveEventsOf(agent))
      const collected = response.text()
      await failedSend(agent)
      const body = await collected

      expect(body).toContain('provider exploded')
      expect(body).toContain('"finish"')
    })
  })

  test('its message passes the redactor', async () => {
    const secret = 'ghp_abcdefghijklmnopqrstuvwxyz0123456789'
    await withChat(async (chat) => {
      const agent = chat.agent({ steps: [{ throws: new Error(`bad token ${secret}`) }] })
      const collected = chunksOf(
        toUIMessageStream(liveEventsOf(agent), { redact: redactValues([secret]) }),
      )
      await failedSend(agent)
      const chunks = await collected

      expect(errorsOf(chunks).join('')).toContain('[redacted]')
      expect(errorsOf(chunks).join('')).not.toContain(secret)
    })
  })

  test('still ends the message the reader already opened', async () => {
    await withChat(async (chat) => {
      const agent = chat.agent({ steps: [{ throws: new Error('boom') }] })
      const collected = collect(toUIMessageStream(liveEventsOf(agent)))
      await failedSend(agent)

      expect(await collected).toHaveLength(1)
    })
  })
})

describe('a failed thread read back', () => {
  test('its status carries the failure message', async () => {
    await withChat(async (chat) => {
      const agent = chat.agent({ steps: [{ throws: new Error('429 rate limited') }] })
      await failedSend(agent)
      const restored = await restoreChat({ agent })

      expect(restored.status.status).toBe(EAgentStatus.Failed)
      expect(restored.status.failure?.message).toContain('429 rate limited')
      expect((await agent.status()).failure?.message).toContain('429 rate limited')
    })
  })
})

const liveEventsOf = (agent: Agent): AsyncIterable<{ type: string }> =>
  (async function* () {
    for await (const event of agent.events()) {
      yield event
      if (event.type === 'turn-end') return
    }
  })()
