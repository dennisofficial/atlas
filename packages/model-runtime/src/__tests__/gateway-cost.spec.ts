import { describe, expect, test } from 'bun:test'

import type { LanguageModelV4StreamPart } from '@ai-sdk/provider'
import { MockLanguageModelV4 } from 'ai/test'

import type { Assembled } from '@dltech/atlas-core'

import { AiSdkModelPort } from '../ai-sdk-model-port'

const assembled: Assembled = {
  system: [],
  messages: [
    {
      message: { role: 'user', content: [{ type: 'text', text: 'hello' }] },
      origin: { sessionId: 's', seq: 1 } as never,
    },
  ],
}

const usage = {
  inputTokens: { total: 12, noCache: 12, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 3, text: 3, reasoning: 0 },
}

const modelStreaming = (parts: readonly LanguageModelV4StreamPart[]): MockLanguageModelV4 =>
  new MockLanguageModelV4({
    provider: 'gateway',
    modelId: 'anthropic/claude-opus-4.5',
    doStream: async () => ({
      stream: new ReadableStream<LanguageModelV4StreamPart>({
        start(controller) {
          for (const part of parts) controller.enqueue(part)
          controller.close()
        },
      }),
    }),
  })

const answer = (finish: LanguageModelV4StreamPart): readonly LanguageModelV4StreamPart[] => [
  { type: 'stream-start', warnings: [] },
  { type: 'text-start', id: 't' },
  { type: 'text-delta', id: 't', delta: 'done' },
  { type: 'text-end', id: 't' },
  finish,
]

const stepOf = (model: MockLanguageModelV4) =>
  new AiSdkModelPort({ model }).step({
    assembled,
    tools: [],
    signal: new AbortController().signal,
  })

describe('the gateway billed cost', () => {
  test('reads the dollars the gateway reported for the call', async () => {
    const model = modelStreaming(
      answer({
        type: 'finish',
        finishReason: { unified: 'stop', raw: 'stop' },
        usage,
        providerMetadata: { gateway: { generationId: 'gen_1', cost: 0.0123 } },
      }),
    )

    const result = await stepOf(model)

    expect(result.billedUsd).toBe(0.0123)
  })

  test('accepts a numeric string', async () => {
    const model = modelStreaming(
      answer({
        type: 'finish',
        finishReason: { unified: 'stop', raw: 'stop' },
        usage,
        providerMetadata: { gateway: { cost: '0.0042' } },
      }),
    )

    const result = await stepOf(model)

    expect(result.billedUsd).toBe(0.0042)
  })

  test('falls back to the market cost when the gateway sends no charge', async () => {
    const model = modelStreaming(
      answer({
        type: 'finish',
        finishReason: { unified: 'stop', raw: 'stop' },
        usage,
        providerMetadata: { gateway: { generationId: 'gen_1', marketCost: 0.0068 } },
      }),
    )

    const result = await stepOf(model)

    expect(result.billedUsd).toBe(0.0068)
  })

  test('reports nothing when the provider is not the gateway', async () => {
    const model = modelStreaming(
      answer({
        type: 'finish',
        finishReason: { unified: 'stop', raw: 'stop' },
        usage,
      }),
    )

    const result = await stepOf(model)

    expect(result).not.toHaveProperty('billedUsd')
  })

  test('reports nothing when the gateway sends no cost', async () => {
    const model = modelStreaming(
      answer({
        type: 'finish',
        finishReason: { unified: 'stop', raw: 'stop' },
        usage,
        providerMetadata: { gateway: { generationId: 'gen_1' } },
      }),
    )

    const result = await stepOf(model)

    expect(result).not.toHaveProperty('billedUsd')
  })
})
