import { describe, expect, it } from 'bun:test'

import { MockLanguageModelV4 } from 'ai/test'
import type { LanguageModelV4StreamPart } from '@ai-sdk/provider'

import type { ModelUsage, ProviderPrompt } from '@dltech/atlas-core'

import { runModelStream } from '../ai-sdk-model-port'

const prompt: ProviderPrompt = {
  instructions: [],
  messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
  provider: { id: 'mock', modelId: 'mock-model' },
}

const MESSAGE_START: LanguageModelV4StreamPart = {
  type: 'custom',
  kind: 'anthropic.message_start',
  providerMetadata: {
    anthropic: {
      usage: {
        input_tokens: 12,
        output_tokens: 1,
        cache_read_input_tokens: 900,
        cache_creation_input_tokens: 88,
      },
    },
  },
}

const TEXT: LanguageModelV4StreamPart[] = [
  { type: 'stream-start', warnings: [] },
  MESSAGE_START,
  { type: 'text-start', id: 't' },
  { type: 'text-delta', id: 't', delta: 'partial' },
]

const FINISH: LanguageModelV4StreamPart = {
  type: 'finish',
  finishReason: { unified: 'stop', raw: 'stop' },
  usage: {
    inputTokens: { total: 1000, noCache: 12, cacheRead: 900, cacheWrite: 88 },
    outputTokens: { total: 40, text: 40, reasoning: 0 },
  },
}

const modelStreaming = (parts: LanguageModelV4StreamPart[]) =>
  new MockLanguageModelV4({
    doStream: async () => ({
      stream: new ReadableStream<LanguageModelV4StreamPart>({
        start(controller) {
          for (const part of parts) controller.enqueue(part)
          controller.close()
        },
      }),
    }),
  })

const reportsOf = async (parts: LanguageModelV4StreamPart[]): Promise<ModelUsage[]> => {
  const reports: ModelUsage[] = []
  await runModelStream({
    model: modelStreaming(parts),
    prompt,
    tools: [],
    signal: new AbortController().signal,
    onUsage: (usage) => reports.push(usage),
  }).catch(() => undefined)
  return reports
}

describe('the usage a model stream reports', () => {
  it('reports the prompt usage Anthropic bills at message start before a stream fails', async () => {
    const reports = await reportsOf([
      ...TEXT,
      { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } },
    ])

    expect(reports).toEqual([
      { inputTokens: 1000, outputTokens: 1, cacheReadTokens: 900, cacheWriteTokens: 88 },
    ])
  })

  it('reports the final usage once the stream finishes', async () => {
    const reports = await reportsOf([...TEXT, { type: 'text-end', id: 't' }, FINISH])

    expect(reports.at(-1)).toEqual({
      inputTokens: 1000,
      outputTokens: 40,
      cacheReadTokens: 900,
      cacheWriteTokens: 88,
    })
  })
})
