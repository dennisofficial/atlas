import { describe, expect, test } from 'bun:test'
import { tool } from 'ai'
import { z } from 'zod'

const echoTool = {
  echo: tool({
    description: 'echo a number',
    inputSchema: z.object({ n: z.number() }),
    execute: async ({ n }: { n: number }) => ({ n }),
  }),
}

import type { UIMessage, UIMessageChunk } from 'ai'

import type { RecordEvent } from '@dltech/atlas-core'

import type { AgentEvent } from '../../events'
import { liveStream } from '../projector'

import { EAgentStatus } from '../../lifecycle'
import type { RemoteStoredEvent } from '../../remote/types'
import { memoryEventStore } from '../../streams/memory'
import type { StoreRow } from '../../streams/port'
import { withChat } from '../../__tests__/chat-fixture'
import { projectChat } from '../chat-projection'
import type { ChatMessage } from '../chat-types'
import { projectorOf } from '../projector'
import { resumableRoute } from '../resume-route'
import {
  appendProjection,
  messagesBefore,
  resumePointOfStore,
  storeFingerprintOf,
} from '../resume-store'
import { toUIMessageStream } from '../ui-stream'
import type { UiStreamOptions } from '../ui-chunks'
import { messagesOf, assistant, call, result, storedRow, user } from './resume-fixture'

const STEPPED = { messagePer: 'step' } satisfies UiStreamOptions
const OPTIONS = {
  ...STEPPED,
  includeToolInputs: true,
  includeToolResults: true,
} satisfies UiStreamOptions

const chunksOf = (args: { rows: readonly RemoteStoredEvent[]; options: UiStreamOptions }) => {
  const projector = projectorOf({ options: args.options, metadataErrors: true })
  const chunks: UIMessageChunk[] = []
  for (const row of args.rows)
    chunks.push(...projector.push(row.event, row.cursor).map((entry) => entry.chunk))
  return chunks
}

const storedMessages = async (args: {
  rows: readonly RemoteStoredEvent[]
  options: UiStreamOptions
}): Promise<ChatMessage[]> => {
  const { messages } = projectChat({
    rows: args.rows.map((row) => row.event) as unknown as RecordEvent[],
    status: { status: EAgentStatus.Completed, pendingInputs: 0 },
    options: args.options,
  })
  return messages.filter((message) => message.role === 'assistant')
}

const replayedMessages = (args: {
  rows: readonly RemoteStoredEvent[]
  options: UiStreamOptions
}): Promise<UIMessage[]> => messagesOf(chunksOf(args).map((chunk) => ({ id: 't', chunk })))

const plain = (value: unknown): unknown => JSON.parse(JSON.stringify(value ?? null)) as unknown

const tersely = (messages: readonly UIMessage[]): unknown =>
  plain(
    messages.map((message) => ({
      id: message.id,
      metadata: message.metadata,
      parts: message.parts.map((part) =>
        part.type === 'dynamic-tool'
          ? { type: part.type, toolCallId: part.toolCallId, state: part.state }
          : part,
      ),
    })),
  )

const turnEnded = (seq: number, outcome: string, runId = 'r1'): RemoteStoredEvent =>
  storedRow(seq, { type: 'turn-ended', turnId: `turn-${String(seq)}`, outcome, by: 'agent' }, runId)

const twoSteps: RemoteStoredEvent[] = [
  assistant(1, 'let me look', 'r1'),
  call(2, 'read_file', 'c1', 'r1'),
  result(3, 'read_file', 'c1', 'r1'),
  assistant(4, 'found it', 'r1'),
  turnEnded(5, 'completed', 'r1'),
]

test('one message per step, named by the run and the step index', async () => {
  const messages = await storedMessages({ rows: twoSteps, options: { ...STEPPED } })
  expect(messages.map((message) => message.id)).toEqual(['r1#0', 'r1#1'])
  const replayed = await replayedMessages({ rows: twoSteps, options: { ...STEPPED } })
  expect(tersely(replayed)).toEqual(tersely(messages))
})

test('a reconnect inside a step replays only that step', async () => {
  const store = memoryEventStore()
  const rows: StoreRow[] = twoSteps.map((row) => ({
    id: `e${String(row.cursor)}`,
    event: row.event,
  }))
  await appendProjection({ store, streamId: 's', rows, options: { ...STEPPED } })
  const point = await resumePointOfStore({ store, streamId: 's', last: 1, options: { ...STEPPED } })
  expect(point.messages.map((message) => message.id)).toEqual(['r1#1'])
  const route = resumableRoute({
    store,
    streamId: 's',
    options: { ...STEPPED },
    follow: false,
  })
  const response = await route(
    new Request('https://x.test', { headers: { 'Last-Event-ID': point.resumeFrom } }),
  )
  const body = await response.text()
  const frames = body.split('\n\n').flatMap((frame) => {
    const data = /^data: (.*)$/m.exec(frame)?.[1]
    return data === undefined || data === '[DONE]' ? [] : [JSON.parse(data) as UIMessageChunk]
  })
  const replayed = await messagesOf(frames.map((chunk) => ({ id: 't', chunk })))
  expect(tersely(replayed)).toEqual(tersely(point.messages))
})

test('turn metadata sits on the last step message, live and replayed', async () => {
  const rows: RemoteStoredEvent[] = [
    assistant(1, 'first', 'r1'),
    assistant(2, 'second', 'r1'),
    storedRow(
      3,
      { type: 'run-failed', failure: { kind: 'provider', message: 'provider failed' } },
      'r1',
    ),
    turnEnded(4, 'failed', 'r1'),
  ]
  const stored = await storedMessages({ rows, options: { ...STEPPED } })
  const replayed = await replayedMessages({ rows, options: { ...STEPPED } })
  expect(stored.map((message) => message.id)).toEqual(['r1#0', 'r1#1'])
  expect(stored.at(-1)?.metadata).toMatchObject({ error: 'provider failed' })
  expect(tersely(replayed)).toEqual(tersely(stored))
})

test('a typed result lands on the last step message', async () => {
  const rows: RemoteStoredEvent[] = [
    assistant(1, 'checking', 'r1'),
    call(2, 'final_answer', 'f1', 'r1'),
    storedRow(
      3,
      { type: 'tool-result', name: 'final_answer', callId: 'f1', output: { ok: true } },
      'r1',
    ),
    turnEnded(4, 'completed', 'r1'),
  ]
  const stored = await storedMessages({ rows, options: { ...STEPPED } })
  expect(stored.map((message) => message.id)).toEqual(['r1#0'])
  expect(stored.at(-1)?.metadata).toMatchObject({ output: { ok: true } })
})

test('a turn that drew no step still gets one message with its outcome', async () => {
  const rows: RemoteStoredEvent[] = [
    user(1),
    turnEnded(2, 'stopped', 'r1'),
    assistant(3, 'next', 'r2'),
  ]
  const stored = await storedMessages({ rows, options: { ...STEPPED } })
  expect(stored.map((message) => message.id)).toEqual(['r1#0', 'r2#0'])
  expect(stored[0]?.metadata).toMatchObject({ interrupted: true })
  const replayed = await replayedMessages({ rows, options: { ...STEPPED } })
  expect(tersely(replayed)).toEqual(tersely(stored))
})

test('a step message carries its own model usage', async () => {
  const rows: RemoteStoredEvent[] = [
    storedRow(
      1,
      {
        type: 'assistant-said',
        parts: [{ type: 'text', text: 'one' }],
        usage: { inputTokens: 100, outputTokens: 10 },
      },
      'r1',
    ),
    storedRow(
      2,
      {
        type: 'assistant-said',
        parts: [{ type: 'text', text: 'two' }],
        usage: { inputTokens: 200, outputTokens: 20 },
      },
      'r1',
    ),
    turnEnded(3, 'completed', 'r1'),
  ]
  const stored = await storedMessages({ rows, options: { ...STEPPED } })
  expect(stored.map((message) => message.metadata?.usage)).toEqual([
    { inputTokens: 100, outputTokens: 10 },
    { inputTokens: 200, outputTokens: 20 },
  ])
  expect(tersely(await replayedMessages({ rows, options: { ...STEPPED } }))).toEqual(
    tersely(stored),
  )
})

test('a user marker lands at the first part of the next step message', async () => {
  const rows: RemoteStoredEvent[] = [
    user(1),
    assistant(2, 'first', 'r1'),
    assistant(3, 'second', 'r1'),
  ]
  const live = await replayedMessages({
    rows,
    options: { ...STEPPED, includeUserMessages: true },
  })
  expect(live.map((message) => message.id)).toEqual(['r1#0', 'r1#1'])
  expect(live[0]?.parts[0]?.type).toBe('data-user-message')
  expect(live[1]?.parts.map((part) => part.type)).toEqual(['text'])
})

test('the two modes never share a projection fingerprint', () => {
  expect(storeFingerprintOf({ messagePer: 'step' })).not.toBe(storeFingerprintOf({}))
  expect(storeFingerprintOf({ messagePer: 'turn' })).toBe(storeFingerprintOf({}))
})

test('toUIMessageStream draws one message per step from stored rows', async () => {
  const rows = twoSteps.map((row) => row.event)
  const chunks: UIMessageChunk[] = []
  const reader = toUIMessageStream(rows as never, { ...STEPPED }).getReader()
  for (;;) {
    const next = await reader.read()
    if (next.done === true) break
    chunks.push(next.value)
  }
  const messages = await messagesOf(chunks.map((chunk) => ({ id: 't', chunk })))
  expect(messages.map((message) => message.id)).toEqual(['r1#0', 'r1#1'])
})

test('the default is one message per turn, unchanged', async () => {
  const messages = await storedMessages({ rows: twoSteps, options: {} })
  expect(messages).toHaveLength(1)
  expect(messages[0]?.id).toBe('e1')
})

test('a reload of a stepped stream pages by step', async () => {
  const store = memoryEventStore()
  const rows: StoreRow[] = [
    ...twoSteps,
    assistant(6, 'third', 'r2'),
    turnEnded(7, 'completed', 'r2'),
  ].map((row) => ({ id: `e${String(row.cursor)}`, event: row.event }))
  await appendProjection({ store, streamId: 's', rows, options: { ...STEPPED } })
  const point = await resumePointOfStore({ store, streamId: 's', last: 2, options: { ...STEPPED } })
  expect(point.messages.map((message) => message.id)).toEqual(['r1#1', 'r2#0'])
  const before = await messagesBefore({
    store,
    streamId: 's',
    before: 'r1#1',
    limit: 5,
    options: { ...STEPPED },
  })
  expect(before.map((message) => message.id)).toEqual(['r1#0'])
  expect(await messagesBefore({ store, streamId: 's', before: 'r1#1', limit: 5 })).toEqual([])
})

describe('a real recorded turn', () => {
  test('live and stored projections draw the same step messages', async () => {
    await withChat(async (chat) => {
      const agent = chat.agent({
        steps: [{ calls: [{ callId: 'c0', name: 'echo', input: { n: 1 } }] }, { text: 'answered' }],
        tools: echoTool,
      })
      const recorded: AgentEvent[] = []
      const pump = (async () => {
        for await (const event of agent.events()) {
          recorded.push(event)
          if (event.type === 'turn-end') return
        }
      })()
      await agent.send('go')
      await pump

      const chunks: UIMessageChunk[] = []
      const reader = liveStream(recorded, OPTIONS).getReader()
      for (;;) {
        const next = await reader.read()
        if (next.done === true) break
        chunks.push(next.value)
      }
      const live = await messagesOf(chunks.map((chunk) => ({ id: 't', chunk })))
      const rows = (await agent.snapshot?.())?.rows ?? []
      const stored = await storedMessages({
        rows: rows.map((row) => ({ cursor: row.seq, event: row as unknown as never })),
        options: OPTIONS,
      })
      expect(live).toHaveLength(2)
      expect(live.map((message) => message.id)).toEqual(stored.map((message) => message.id))
      expect(plain(live)).toEqual(plain(stored))
    })
  })
})
