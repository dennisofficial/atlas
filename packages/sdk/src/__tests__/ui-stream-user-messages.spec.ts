import { describe, expect, test } from 'bun:test'

import { readUIMessageStream, type UIMessageChunk } from 'ai'

import { ELane, redactValues, restoreChat, type Agent } from '../index'
import type { ChatMessage } from '../vercel/chat-types'
import { toUIMessageStream, uiMessageStreamResponse } from '../vercel/ui-stream'
import { withChat } from './chat-fixture'

type Chunk = UIMessageChunk & { id?: string; data?: unknown }

type Said = { id: string; text: string; receivedAt: string }

const collect = async (stream: ReadableStream<UIMessageChunk>): Promise<ChatMessage[]> => {
  const latest = new Map<string, ChatMessage>()
  for await (const update of readUIMessageStream<ChatMessage>({ stream }))
    latest.set(update.id, update)
  return [...latest.values()]
}

const chunksOf = async (stream: ReadableStream<UIMessageChunk>): Promise<Chunk[]> => {
  const chunks: Chunk[] = []
  for await (const chunk of stream) chunks.push(chunk as Chunk)
  return chunks
}

const markersOf = (chunks: readonly Chunk[]): Chunk[] =>
  chunks.filter((chunk) => chunk.type === 'data-user-message')

const saidOf = (chunk: Chunk | undefined): Said => chunk?.data as Said

const rowsOf = async (agent: Agent): Promise<readonly { type: string }[]> =>
  (await agent.snapshot?.())?.rows ?? []

const jsonRows = (rows: readonly unknown[]): { type: string }[] =>
  rows.map((row) => JSON.parse(JSON.stringify(row)) as { type: string })

const eventsOf = (rows: readonly { type: string }[]) =>
  (async function* () {
    for (const row of rows) yield row
  })()

const untilTurnEnd = async function* (agent: Agent, turns = 1) {
  let ended = 0
  for await (const event of agent.events()) {
    yield event
    if (event.type !== 'turn-end') continue
    ended += 1
    if (ended >= turns) return
  }
}

describe('user messages in the UI stream', () => {
  test('carries nothing extra unless the option is on', async () => {
    await withChat(async (chat) => {
      const agent = chat.agent({ steps: [{ text: 'one' }] })
      await agent.send('first')

      expect(markersOf(await chunksOf(toUIMessageStream(await rowsOf(agent))))).toEqual([])
    })
  })

  test('marks each user message once, in event order', async () => {
    await withChat(async (chat) => {
      const agent = chat.agent({ steps: [{ text: 'one' }, { text: 'two' }] })
      await agent.send('first')
      await agent.send('second')
      const rows = await rowsOf(agent)
      const userRows = rows.flatMap((row) =>
        row.type === 'user-said'
          ? [row as unknown as { id: string; text: string; at: string }]
          : [],
      )

      const chunks = await chunksOf(toUIMessageStream(rows, { includeUserMessages: true }))
      const found = markersOf(chunks)

      expect(found.map((chunk) => chunk.id)).toEqual(userRows.map((row) => row.id))
      expect(found.map((chunk) => saidOf(chunk).text)).toEqual(['first', 'second'])
      expect(found.map((chunk) => saidOf(chunk).receivedAt)).toEqual(userRows.map((row) => row.at))
      expect(chunks.findIndex((chunk) => chunk.type === 'start')).toBeLessThan(
        chunks.indexOf(found[0] as Chunk),
      )
    })
  })

  test('keeps the same user messages restoreChat returns', async () => {
    await withChat(async (chat) => {
      const agent = chat.agent({ steps: [{ text: 'one' }] })
      await agent.send('first')
      const rows = await rowsOf(agent)

      const restored = await restoreChat({ agent })
      const streamed = await chunksOf(toUIMessageStream(rows, { includeUserMessages: true }))
      const users = restored.messages.filter((message) => message.role === 'user')
      const found = markersOf(streamed)

      expect(found.map((chunk) => chunk.id)).toEqual(users.map((message) => message.id))
      for (const message of users) {
        const text = message.parts.flatMap((part) => (part.type === 'text' ? [part.text] : []))
        expect(text.join('')).toBe(saidOf(found.find((chunk) => chunk.id === message.id)).text)
        expect(message.role).toBe('user')
      }
      expect(await collect(toUIMessageStream(rows, { includeUserMessages: true }))).toHaveLength(1)
    })
  })

  test('sends a staff message with its lane, sender and redacted text', async () => {
    const secret = 'ghp_abcdefghijklmnopqrstuvwxyz0123456789'
    await withChat(async (chat) => {
      const agent = chat.agent({ steps: [{ text: 'ok' }] })
      await agent.send({ text: `note ${secret}`, lane: ELane.Agent, from: 'alice' })

      const found = markersOf(
        await chunksOf(
          toUIMessageStream(await rowsOf(agent), {
            includeUserMessages: true,
            includeOtherLanes: true,
            redact: redactValues([secret]),
          }),
        ),
      )

      expect(found).toHaveLength(1)
      expect(found[0]?.data).toMatchObject({
        lane: ELane.Agent,
        from: 'alice',
        text: 'note [redacted]',
      })
    })
  })

  test('leaves out another lane unless includeOtherLanes is set', async () => {
    await withChat(async (chat) => {
      const agent = chat.agent({ steps: [{ text: 'ok' }] })
      await agent.send({ text: 'staff only', lane: ELane.Agent, from: 'alice' })

      expect(
        markersOf(
          await chunksOf(toUIMessageStream(await rowsOf(agent), { includeUserMessages: true })),
        ),
      ).toEqual([])
    })
  })

  test('lets a function name the part, as Lotus does', async () => {
    await withChat(async (chat) => {
      const agent = chat.agent({ steps: [{ text: 'ok' }] })
      await agent.send('hello')

      const chunks = await chunksOf(
        toUIMessageStream(await rowsOf(agent), {
          includeUserMessages: (message) => ({
            type: 'data-lotus-message',
            id: message.id,
            data: { messageId: message.id },
          }),
        }),
      )
      const found = chunks.filter((chunk) => chunk.type === 'data-lotus-message')

      expect(found).toHaveLength(1)
      expect(found[0]?.data).toEqual({ messageId: found[0]?.id ?? '' })
    })
  })

  test('marks a live user message before the reply that follows', async () => {
    await withChat(async (chat) => {
      const agent = chat.agent({ steps: [{ text: 'one' }, { text: 'two' }] })
      const collected = chunksOf(
        toUIMessageStream(untilTurnEnd(agent, 2), { includeUserMessages: true }),
      )
      await agent.send('first')
      await agent.send('second')
      const chunks = await collected
      const found = markersOf(chunks)

      expect(found.map((chunk) => saidOf(chunk).text)).toEqual(['first', 'second'])
      const starts = chunks.flatMap((chunk, index) => (chunk.type === 'start' ? [index] : []))
      expect(starts).toHaveLength(2)
      expect(starts[0] as number).toBeLessThan(chunks.indexOf(found[0] as Chunk))
      expect(chunks.indexOf(found[0] as Chunk)).toBeLessThan(starts[1] as number)
    })
  })

  test('marks rows that arrived over the wire', async () => {
    await withChat(async (chat) => {
      const agent = chat.agent({ steps: [{ text: 'one' }] })
      await agent.send('first')
      const rows = jsonRows(await rowsOf(agent))

      const found = markersOf(
        await chunksOf(toUIMessageStream(eventsOf(rows), { includeUserMessages: true })),
      )

      expect(found).toHaveLength(1)
      expect(found[0]?.data).toMatchObject({ text: 'first' })
      expect(saidOf(found[0]).receivedAt).toHaveLength(24)
    })
  })

  test('reaches the response body as a data part', async () => {
    await withChat(async (chat) => {
      const agent = chat.agent({ steps: [{ text: 'one' }] })
      await agent.send('first')
      const response = uiMessageStreamResponse(await rowsOf(agent), { includeUserMessages: true })

      expect(await response.text()).toContain('"type":"data-user-message"')
    })
  })
})
