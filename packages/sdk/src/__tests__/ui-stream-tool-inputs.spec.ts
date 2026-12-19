import { describe, expect, test } from 'bun:test'

import { readUIMessageStream, type UIMessageChunk } from 'ai'

import {
  EAgentStatus,
  redactValues,
  restoreChat,
  type Agent,
  type RestoredToolInput,
} from '../index'
import type { ChatMessage } from '../vercel/chat-types'
import { toUIMessageStream, type UiStreamOptions } from '../vercel/ui-stream'
import { askOnce, partFor, withChat, writeTool, type Chat } from './chat-fixture'

const status = { status: EAgentStatus.Completed, pendingInputs: 0 }

const collect = async (stream: ReadableStream<UIMessageChunk>): Promise<ChatMessage[]> => {
  const latest = new Map<string, ChatMessage>()
  for await (const update of readUIMessageStream<ChatMessage>({ stream }))
    latest.set(update.id, update)
  return [...latest.values()]
}

const untilTurnEnd = async function* (agent: Agent, turns = 1) {
  let ended = 0
  for await (const event of agent.events()) {
    yield event
    if (event.type !== 'turn-end') continue
    ended += 1
    if (ended >= turns) return
  }
}

const jsonRows = (rows: readonly unknown[]): { type: string }[] =>
  rows.map((row) => JSON.parse(JSON.stringify(row)) as { type: string })

const eventsOf = (rows: readonly { type: string }[]) =>
  (async function* () {
    for (const row of rows) yield row
  })()

const pathOf = (call: RestoredToolInput): unknown => ({
  path: (call.input as { path: string }).path,
})

const inputOf = async (args: {
  source: Parameters<typeof toUIMessageStream>[0]
  options: UiStreamOptions
}): Promise<unknown> => {
  const messages = await collect(toUIMessageStream(args.source, args.options))
  return partFor({ status, messages }, 'c1')?.input
}

const answered = async (chat: Chat): Promise<Agent> => {
  const agent = chat.agent({ steps: [...askOnce, { text: 'written' }], tools: writeTool([]) })
  await agent.send('write a.txt')
  await agent.respondToApproval({ callId: 'c1', approved: true })
  return agent
}

describe('includeToolInputs as a function', () => {
  test('replays the value the function returns, as restoreChat does', async () => {
    await withChat(async (chat) => {
      const agent = await answered(chat)
      const rows = (await agent.snapshot?.())?.rows ?? []

      const restored = await restoreChat({
        agent,
        includeToolInputs: pathOf,
        includeToolResults: true,
      })
      const streamed = await inputOf({
        source: rows,
        options: { includeToolInputs: pathOf, includeToolResults: true },
      })

      expect(streamed).toEqual({ path: 'a.txt' })
      expect(partFor(restored, 'c1')?.input).toEqual({ path: 'a.txt' })
    })
  })

  test('withholds the input when the function returns undefined', async () => {
    await withChat(async (chat) => {
      const agent = await answered(chat)
      const rows = (await agent.snapshot?.())?.rows ?? []

      expect(
        await inputOf({
          source: rows,
          options: { includeToolInputs: () => undefined, includeToolResults: true },
        }),
      ).toBeUndefined()
    })
  })

  test('always shows the input a pending approval needs', async () => {
    await withChat(async (chat) => {
      const agent = chat.agent({ steps: askOnce, tools: writeTool([]) })
      await agent.send('write a.txt')
      const rows = (await agent.snapshot?.())?.rows ?? []

      expect(
        await inputOf({ source: rows, options: { includeToolInputs: () => undefined } }),
      ).toEqual({ path: 'a.txt' })
    })
  })

  test('redacts the value the function returns', async () => {
    const secret = 'ghp_abcdefghijklmnopqrstuvwxyz0123456789'
    await withChat(async (chat) => {
      const agent = chat.agent({
        steps: [
          { calls: [{ callId: 'c1', name: 'write', input: { path: `${secret}.txt` } }] },
          { text: 'written' },
        ],
        tools: writeTool([]),
      })
      await agent.send('write the token file')
      await agent.respondToApproval({ callId: 'c1', approved: true })
      const rows = (await agent.snapshot?.())?.rows ?? []

      expect(
        await inputOf({
          source: rows,
          options: {
            includeToolInputs: (call) => ({
              note: `saw ${(call.input as { path: string }).path}`,
            }),
            redact: redactValues([secret]),
          },
        }),
      ).toEqual({ note: 'saw [redacted].txt' })
    })
  })

  test('applies to a live run', async () => {
    await withChat(async (chat) => {
      const agent = chat.agent({ steps: [...askOnce, { text: 'written' }], tools: writeTool([]) })
      const stream = toUIMessageStream(untilTurnEnd(agent, 2), { includeToolInputs: pathOf })
      const collected = collect(stream)
      await agent.send('write a.txt')
      await agent.respondToApproval({ callId: 'c1', approved: true })
      const messages = await collected

      expect(partFor({ status, messages }, 'c1')?.input).toEqual({ path: 'a.txt' })
    })
  })

  test('applies to rows that arrived over the wire', async () => {
    await withChat(async (chat) => {
      const agent = await answered(chat)
      const rows = jsonRows((await agent.snapshot?.())?.rows ?? [])

      expect(
        await inputOf({
          source: eventsOf(rows),
          options: { includeToolInputs: pathOf, includeToolResults: true },
        }),
      ).toEqual({ path: 'a.txt' })
    })
  })
})

const chunksOf = async (args: {
  events: readonly { type: string }[]
  options: UiStreamOptions
}): Promise<UIMessageChunk[]> => {
  const chunks: UIMessageChunk[] = []
  for await (const chunk of toUIMessageStream(
    (async function* () {
      for (const event of args.events) yield event
    })(),
    args.options,
  ))
    chunks.push(chunk)
  return chunks
}

const streamedWrite = [
  {
    type: 'chunk',
    key: { runId: 'r' },
    chunk: { type: 'tool-input-start', callId: 'c', name: 'write' },
  },
  {
    type: 'chunk',
    key: { runId: 'r' },
    chunk: { type: 'tool-input-delta', callId: 'c', text: '{"content":"RAW_SECRET"}' },
  },
  { type: 'chunk', key: { runId: 'r' }, chunk: { type: 'tool-input-end', callId: 'c' } },
  {
    type: 'chunk',
    key: { runId: 'r' },
    chunk: { type: 'tool-call', callId: 'c', name: 'write', input: { content: 'RAW_SECRET' } },
  },
  { type: 'turn-end' },
] as const

describe('raw tool-input streaming', () => {
  test('withholds the raw deltas when the function returns a summary', async () => {
    const chunks = await chunksOf({
      events: streamedWrite,
      options: { includeToolInputs: () => ({ summary: 'small' }) },
    })

    expect(JSON.stringify(chunks)).not.toContain('RAW_SECRET')
    expect(JSON.stringify(chunks)).toContain('small')
  })

  test('withholds the raw deltas when inputs are off', async () => {
    const chunks = await chunksOf({ events: streamedWrite, options: { includeToolInputs: false } })

    expect(JSON.stringify(chunks)).not.toContain('RAW_SECRET')
  })

  test('shows the raw deltas when includeToolInputs is true', async () => {
    const chunks = await chunksOf({ events: streamedWrite, options: { includeToolInputs: true } })

    expect(JSON.stringify(chunks)).toContain('RAW_SECRET')
  })
})
