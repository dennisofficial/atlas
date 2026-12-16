import { afterEach, beforeEach, describe, expect, it, vi } from 'bun:test'
import type { LanguageModelV4StreamPart } from '@ai-sdk/provider'
import { MockLanguageModelV4 } from 'ai/test'
import { StreamStallError } from '@dltech/atlas-agent'
import { EFinishReason, EProviderFailureKind, type ProviderIdentity } from '@dltech/atlas-core'

import { runModelStream } from '../ai-sdk-model-port'
import { normalized, transient } from './normalize-fixture'

const kimi = { id: 'inference', modelId: 'kimi-k3-fast' }
const chunksPerMinute = 12
const start: LanguageModelV4StreamPart = { type: 'reasoning-start', id: 'r' }
const think: LanguageModelV4StreamPart = { type: 'reasoning-delta', id: 'r', delta: 'more' }
const finish: LanguageModelV4StreamPart = {
  type: 'finish',
  finishReason: { unified: 'stop', raw: 'stop' },
  usage: {
    inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
    outputTokens: { total: 1, text: 1, reasoning: 0 },
  },
}

const attempt = (args: {
  provider?: ProviderIdentity
  before?: number
  after?: number
  caller?: AbortController
}) => {
  const provider = args.provider ?? kimi
  const caller = args.caller ?? new AbortController()
  const parts: LanguageModelV4StreamPart[] = [
    { type: 'stream-start', warnings: [] },
    start,
    ...Array.from({ length: (args.before ?? 6) * chunksPerMinute }, () => think),
    { type: 'reasoning-end', id: 'r' },
    { type: 'text-start', id: 't' },
    ...Array.from({ length: (args.after ?? 1) * chunksPerMinute }, () => ({
      type: 'text-delta' as const,
      id: 't',
      delta: 'answer',
    })),
    { type: 'text-end', id: 't' },
    finish,
  ]
  let aborted = false
  const model = new MockLanguageModelV4({
    provider: provider.id,
    modelId: provider.modelId,
    doStream: async ({ abortSignal }) => {
      abortSignal?.addEventListener('abort', () => {
        aborted = true
      })
      return {
        stream: new ReadableStream<LanguageModelV4StreamPart>({
          pull(controller) {
            const part = parts.shift()
            if (part === undefined) controller.close()
            else controller.enqueue(part)
          },
        }),
      }
    },
  })
  const result = runModelStream({
    model,
    signal: caller.signal,
    tools: [],
    prompt: {
      provider,
      instructions: [],
      messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
    },
    onChunk: (chunk) => {
      if (chunk.type === 'reasoning-delta' || chunk.type === 'text-delta')
        vi.advanceTimersByTime(60_000 / chunksPerMinute)
      if (chunk.type === 'reasoning-delta') args.caller?.abort()
      return chunk
    },
  })
  return { result, aborted: () => aborted, caller }
}

describe('time to first output', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('aborts only the attempt when Inference Kimi keeps reasoning without output', async () => {
    const run = attempt({})
    const error = await run.result.catch((cause: unknown) => cause)
    expect(error).toBeInstanceOf(StreamStallError)
    expect(error).toHaveProperty(
      'message',
      'the model kept reasoning without returning text or a tool call',
    )
    expect(normalized(error)).toMatchObject(transient(EProviderFailureKind.Stalled))
    expect(run.aborted()).toBe(true)
    expect(run.caller.signal.aborted).toBe(false)
  })

  it('does not limit the duration of an answer after output begins', async () => {
    const run = attempt({ before: 4, after: 8 })
    expect((await run.result).finishReason).toBe(EFinishReason.Stop)
    expect(run.aborted()).toBe(false)
  })

  it('keeps the existing reasoning budget for other models', async () => {
    const run = attempt({ provider: { ...kimi, modelId: 'another-model' } })
    expect((await run.result).finishReason).toBe(EFinishReason.Stop)
  })

  it('does not classify a caller cancellation as a stall', async () => {
    const run = attempt({ caller: new AbortController() })
    expect((await run.result).finishReason).toBe(EFinishReason.Other)
    expect(run.caller.signal.aborted).toBe(true)
  })
})
