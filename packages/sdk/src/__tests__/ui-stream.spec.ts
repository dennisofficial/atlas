import { describe, expect, test } from 'bun:test'

import { readUIMessageStream, type UIMessageChunk } from 'ai'

import { type ChatMessage } from '../vercel/chat-types'
import { type Agent, EAgentStatus, restoreChat, type RestoreChatOptions } from '../index'
import type { Redact } from '../redact'
import { toUIMessageStream, uiMessageStreamResponse } from '../vercel/ui-stream'
import { askOnce, partFor, twoAsks, withChat, writeTool } from './chat-fixture'

const collect = async (stream: ReadableStream<UIMessageChunk>): Promise<ChatMessage[]> => {
  const latest = new Map<string, ChatMessage>()
  for await (const update of readUIMessageStream<ChatMessage>({ stream }))
    latest.set(update.id, update)
  return [...latest.values()]
}

const plain = (value: unknown): unknown => JSON.parse(JSON.stringify(value ?? null)) as unknown

const normalized = (messages: readonly ChatMessage[]): unknown[] =>
  messages.map((message) => ({
    ...message,
    parts: (plain(message.parts) as { id?: string; type: string }[]).map((part) =>
      part.type === 'reasoning' ? { ...part, id: undefined } : part,
    ),
  })) as unknown[]

const untilTurnEnd = async function* (agent: Agent, turns = 1) {
  let ended = 0
  for await (const event of agent.events()) {
    yield event
    if (event.type !== 'turn-end') continue
    ended += 1
    if (ended >= turns) return
  }
}

const restoreOptions = {
  includeReasoning: true,
  includeToolInputs: true,
  includeToolResults: true,
} satisfies RestoreChatOptions

describe('streaming a stored thread into UI chunks', () => {
  test('reproduces the messages restoreChat returns', async () => {
    await withChat(async (chat) => {
      const ran: string[] = []
      const tools = writeTool(ran)
      const agent = chat.agent({ steps: [...askOnce, { text: 'written' }], tools })
      await agent.send('write a.txt')
      await agent.respondToApproval({ callId: 'c1', approved: true })

      const restored = await restoreChat({ agent, ...restoreOptions })
      const rows = (await agent.snapshot?.())?.rows ?? []
      const streamed = await collect(toUIMessageStream(rows, restoreOptions))

      expect(normalized(streamed)).toEqual(
        normalized(restored.messages.filter((message) => message.role === 'assistant')),
      )
      expect(partFor({ status: restored.status, messages: streamed }, 'c1')).toMatchObject({
        state: 'output-available',
        output: 'wrote a.txt',
      })
    })
  })

  test('replays a pending approval with its input and approval id', async () => {
    await withChat(async (chat) => {
      const tools = writeTool([])
      const agent = chat.agent({ steps: askOnce, tools })
      await agent.send('write a.txt')

      const restored = await restoreChat({ agent, ...restoreOptions })
      const rows = (await agent.snapshot?.())?.rows ?? []
      const streamed = await collect(toUIMessageStream(rows, restoreOptions))

      expect(normalized(streamed)).toEqual(normalized(restored.messages.slice(1)))
      const part = partFor({ status: restored.status, messages: streamed }, 'c1')
      expect(part?.state).toBe('approval-requested')
      expect(part?.input).toEqual({ path: 'a.txt' })
      expect(part?.approval?.id).toBe('c1')
    })
  })

  test('keeps a withheld tool result withheld without the option', async () => {
    await withChat(async (chat) => {
      const tools = writeTool([])
      const agent = chat.agent({ steps: [...askOnce, { text: 'written' }], tools })
      await agent.send('write a.txt')
      await agent.respondToApproval({ callId: 'c1', approved: true })

      const rows = (await agent.snapshot?.())?.rows ?? []
      const streamed = await collect(toUIMessageStream(rows))

      expect(
        partFor(
          { status: { status: EAgentStatus.Completed, pendingInputs: 0 }, messages: streamed },
          'c1',
        ),
      ).toMatchObject({ state: 'input-available' })
      expect(
        partFor(
          { status: { status: EAgentStatus.Completed, pendingInputs: 0 }, messages: streamed },
          'c1',
        )?.input,
      ).toBeUndefined()
    })
  })

  test('separates a second pending approval from an answered first call', async () => {
    await withChat(async (chat) => {
      const tools = writeTool([])
      const agent = chat.agent({ steps: twoAsks, tools })
      await agent.send('write both')
      await agent.respondToApproval({ callId: 'c1', approved: true })

      const rows = (await agent.snapshot?.())?.rows ?? []
      const streamed = await collect(toUIMessageStream(rows, restoreOptions))
      const messages = {
        status: { status: EAgentStatus.AwaitingApproval, pendingInputs: 0, callId: 'c2' },
        messages: streamed,
      }

      expect(partFor(messages, 'c1')?.state).toBe('output-available')
      expect(partFor(messages, 'c2')).toMatchObject({
        state: 'approval-requested',
        input: { path: 'b.txt' },
      })
    })
  })
})

describe('streaming a live turn into UI chunks', () => {
  const liveStep = { runId: 'run-1', step: 1, attempt: 0 }

  const liveChunk = (chunk: {
    type: string
    [key: string]: unknown
  }): { type: string; [key: string]: unknown } => ({
    type: 'chunk',
    key: liveStep,
    chunk,
  })

  test('draws two streamed text blocks and the stored row once each', async () => {
    const live = async function* (): AsyncGenerator<{
      type: string
      [key: string]: unknown
    }> {
      yield liveChunk({ type: 'text-start', id: 't1' })
      yield liveChunk({ type: 'text-delta', id: 't1', text: 'first' })
      yield liveChunk({ type: 'text-end', id: 't1' })
      yield liveChunk({ type: 'text-start', id: 't2' })
      yield liveChunk({ type: 'text-delta', id: 't2', text: 'second' })
      yield liveChunk({ type: 'text-end', id: 't2' })
      yield {
        type: 'event',
        event: {
          type: 'assistant-said',
          parts: [
            { type: 'text', text: 'first' },
            { type: 'text', text: 'second' },
          ],
          id: 'e1',
          seq: 1,
          threadId: 'thread-1',
          runId: 'run-1',
          depth: 0,
          at: '2026-12-19T00:00:00.000Z',
        },
      }
      yield { type: 'turn-end', outcome: { status: 'completed', runId: 'run-1' } }
    }

    const messages = await collect(toUIMessageStream(live()))
    const text = messages.flatMap((message) =>
      message.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])),
    )

    expect(text.join('')).toBe('firstsecond')
  })

  test('shows the reply and the settled tool call', async () => {
    await withChat(async (chat) => {
      const tools = writeTool([])
      const agent = chat.agent({ steps: [...askOnce, { text: 'written' }], tools })
      const stream = toUIMessageStream(untilTurnEnd(agent, 2), restoreOptions)
      const collected = collect(stream)
      await agent.send('write a.txt')
      await agent.respondToApproval({ callId: 'c1', approved: true })
      const messages = await collected

      const text = messages.flatMap((message) =>
        message.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])),
      )
      expect(text.join('')).toContain('written')
      expect(
        partFor({ status: { status: EAgentStatus.Completed, pendingInputs: 0 }, messages }, 'c1'),
      ).toMatchObject({ state: 'output-available', output: 'wrote a.txt' })
    })
  })

  test('stops at the approval request and reports it', async () => {
    await withChat(async (chat) => {
      const tools = writeTool([])
      const agent = chat.agent({ steps: askOnce, tools })
      const stream = toUIMessageStream(untilTurnEnd(agent), restoreOptions)
      const collected = collect(stream)
      await agent.send('write a.txt')
      const messages = await collected

      const part = partFor(
        { status: { status: EAgentStatus.AwaitingApproval, pendingInputs: 0 }, messages },
        'c1',
      )
      expect(part?.state).toBe('approval-requested')
      expect(part?.input).toEqual({ path: 'a.txt' })
    })
  })

  test('does not print a flushed tail twice when the stored row follows', async () => {
    const redact: Redact = (value) => value
    const live = async function* (): AsyncGenerator<{
      type: string
      [key: string]: unknown
    }> {
      yield liveChunk({ type: 'text-start', id: 't1' })
      yield liveChunk({ type: 'text-delta', id: 't1', text: 'Hello ' })
      yield liveChunk({ type: 'text-delta', id: 't1', text: 'th' })
      yield liveChunk({ type: 'text-end', id: 't1' })
      yield {
        type: 'event',
        event: {
          type: 'assistant-said',
          parts: [{ type: 'text', text: 'Hello th' }],
          id: 'e1',
          seq: 1,
          threadId: 'thread-1',
          runId: 'run-1',
          depth: 0,
          at: '2026-12-19T00:00:00.000Z',
        },
      }
      yield { type: 'turn-end', outcome: { status: 'completed', runId: 'run-1' } }
    }

    const messages = await collect(toUIMessageStream(live(), { redact }))
    const text = messages.flatMap((message) =>
      message.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])),
    )

    expect(text.join('')).toBe('Hello th')
  })

  test('does not print the reply twice when the stored row follows the deltas', async () => {
    await withChat(async (chat) => {
      const tools = writeTool([])
      const agent = chat.agent({ steps: [{ text: 'Hello there.' }], tools })
      const stream = toUIMessageStream(untilTurnEnd(agent), restoreOptions)
      const collected = collect(stream)
      await agent.send('hello')
      const messages = await collected
      const text = messages.flatMap((message) =>
        message.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])),
      )
      expect(text.join('')).toBe('Hello there.')
    })
  })
})

describe('the response helper', () => {
  test('sets the AI SDK UI message stream headers', async () => {
    await withChat(async (chat) => {
      const agent = chat.agent({ steps: [{ text: 'Hi.' }] })
      await agent.send('Hello.')
      const rows = (await agent.snapshot?.())?.rows ?? []
      const response = uiMessageStreamResponse(rows)

      expect(response.status).toBe(200)
      expect(response.headers.get('x-vercel-ai-ui-message-stream')).toBe('v1')
      expect(await response.text()).toContain('Hi.')
    })
  })
})
