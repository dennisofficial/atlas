import { describe, expect, it } from 'bun:test'
import { z } from 'zod'

import { EEffort, toEventId, type Assembled, type Message } from '@dltech/atlas-core'
import { LogPort, type LogEntry } from '@dltech/atlas-observability'

import { AiSdkModelPort } from '../../ai-sdk-model-port'
import { createProviderModel } from '..'
import { FOLLOW_UP_STREAM, INTERLEAVED_TOOLS } from './interleaved-thinking-fixtures'
import { apiKey, fakeFetch, FakeCredentials, type FakeReply } from './provider-fixtures'

class RecordingLog extends LogPort {
  readonly entries: LogEntry[] = []

  record(entry: LogEntry): void {
    this.entries.push(entry)
  }
}

const PROVIDER = { providerId: 'anthropic', modelId: 'claude-opus-5-5' }

const rejection = (message: string): FakeReply => ({
  status: 400,
  contentType: 'application/json',
  body: JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message } }),
})

const MODIFIED =
  'messages.1.content.4: `thinking` or `redacted_thinking` blocks in the latest assistant message cannot be modified. These blocks must remain as they were in the original response.'

const thought = (text: string) => ({
  type: 'reasoning' as const,
  text,
  providerOptions: { anthropic: { signature: `sig-${text}` } },
})

const conversation: Message[] = [
  { role: 'user', content: [{ type: 'text', text: 'audit it' }] },
  {
    role: 'assistant',
    content: [
      thought('a'),
      { type: 'tool-call', toolCallId: 'toolu_a', toolName: 'read', input: { path: 'a.ts' } },
      thought('b'),
      { type: 'tool-call', toolCallId: 'toolu_b', toolName: 'grep', input: { pattern: 'x' } },
    ],
  },
  {
    role: 'tool',
    content: [
      {
        type: 'tool-result',
        toolCallId: 'toolu_a',
        toolName: 'read',
        output: { type: 'text', value: 'ok' },
      },
      {
        type: 'tool-result',
        toolCallId: 'toolu_b',
        toolName: 'grep',
        output: { type: 'text', value: 'ok' },
      },
    ],
  },
]

const assembled: Assembled = {
  system: [],
  messages: conversation.map((message, index) => ({
    message,
    origin: { eventId: toEventId(`event-${index + 1}`), seq: index + 1 },
  })),
}

const wireSchema = z.object({
  messages: z.array(
    z.object({ role: z.string(), content: z.array(z.object({ type: z.string() })) }),
  ),
})

const assistantBlocksOf = (body: unknown): string[] =>
  wireSchema
    .parse(body)
    .messages.filter((message) => message.role === 'assistant')
    .flatMap((message) => message.content.map((block) => block.type))

const portFor = (replies: readonly FakeReply[]) => {
  const http = fakeFetch(replies)
  const log = new RecordingLog()
  const port = new AiSdkModelPort({
    model: createProviderModel({
      ref: PROVIDER,
      credentials: new FakeCredentials([apiKey('sk-ant-1')]),
      effort: () => EEffort.High,
      fetch: http.fetch,
    }),
    log,
  })
  const step = () =>
    port.step({ assembled, tools: INTERLEAVED_TOOLS, signal: new AbortController().signal })
  return { http, log, step }
}

describe('a provider that rejects the thinking blocks of the latest assistant message', () => {
  it('resends that message once without its thinking blocks and keeps the thread going', async () => {
    const { http, log, step } = portFor([rejection(MODIFIED), { body: FOLLOW_UP_STREAM }])

    const result = await step()

    expect(result.parts).toEqual([{ type: 'text', text: 'done' }])
    expect(assistantBlocksOf(http.requests[0]?.body)).toEqual([
      'thinking',
      'tool_use',
      'thinking',
      'tool_use',
    ])
    expect(assistantBlocksOf(http.requests[1]?.body)).toEqual(['tool_use', 'tool_use'])
    expect(log.entries.at(-1)?.data).toMatchObject({
      layout: ['reasoning', 'tool-call', 'reasoning', 'tool-call'],
      recovered: true,
    })
  })

  it('recovers the same way from a thinking block whose signature the provider refuses', async () => {
    const { http, step } = portFor([
      rejection('messages.1.content.0: Invalid `signature` in `thinking` block'),
      { body: FOLLOW_UP_STREAM },
    ])

    await step()

    expect(assistantBlocksOf(http.requests[1]?.body)).toEqual(['tool_use', 'tool_use'])
  })

  it('surfaces the original refusal when the resend is refused too', async () => {
    const { http, log, step } = portFor([rejection(MODIFIED), rejection('something else')])

    await expect(step()).rejects.toThrow(/cannot be modified/)
    expect(http.requests).toHaveLength(2)
    expect(log.entries.at(-1)?.data).toMatchObject({ recovered: false })
  })

  it('does not resend on an unrelated bad request', async () => {
    const { http, step } = portFor([rejection('prompt is too long'), { body: FOLLOW_UP_STREAM }])

    await expect(step()).rejects.toThrow(/prompt is too long/)
    expect(http.requests).toHaveLength(1)
  })
})
