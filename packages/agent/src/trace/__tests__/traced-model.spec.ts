import { describe, expect, it } from 'bun:test'

import {
  EFailover,
  EFinishReason,
  EModelPurpose,
  EProviderFailureKind,
  EProviderFailureScope,
  EProviderRetry,
  toAccountId,
  toThreadId,
  type Chunk,
} from '@dltech/atlas-core'
import { ESpan, ESpanMark, ESpanSpeed } from '@dltech/atlas-observability'
import { RecordingTracer } from '@dltech/atlas-observability/testing'

import { ModelStreamError } from '../../model/errors'
import { TracedModel } from '../traced-model'

const THREAD = toThreadId('thread-1')

const BARE_STEP = {
  assembled: { system: [], messages: [] },
  tools: [],
  signal: new AbortController().signal,
}

describe('TracedModel', () => {
  it('marks first chunk, reasoning and output once each and keeps the caller filter', async () => {
    const trace = new RecordingTracer()
    const seen: string[] = []
    const model = new TracedModel({
      trace,
      inner: {
        identity: { id: 'p', modelId: 'm' },
        step: async ({ onChunk }) => {
          const chunks: Chunk[] = [
            { type: 'reasoning-delta', id: 'r', text: 'x' },
            { type: 'text-delta', id: 't', text: 'a' },
            { type: 'text-delta', id: 't', text: 'b' },
          ]
          for (const chunk of chunks) onChunk?.(chunk)
          return { parts: [], toolCalls: [], finishReason: EFinishReason.Stop, ranFast: true }
        },
      },
    })

    await trace.span({
      name: ESpan.Turn,
      root: true,
      run: () =>
        model.step({
          ...BARE_STEP,
          onChunk: (chunk) => {
            seen.push(chunk.type)
            return chunk
          },
        }),
    })

    const [call] = trace.named(ESpan.ModelCall)
    expect(call?.marks).toEqual([
      ESpanMark.FirstChunk,
      ESpanMark.FirstReasoning,
      ESpanMark.FirstOutput,
    ])
    expect(seen).toEqual(['reasoning-delta', 'text-delta', 'text-delta'])
    expect(call?.fields.speed).toBe(ESpanSpeed.Fast)
  })

  it('opens its own trace outside a turn and carries the purpose, thread and tokens', async () => {
    const trace = new RecordingTracer()
    const model = new TracedModel({
      trace,
      inner: {
        identity: { id: 'p', modelId: 'm' },
        step: async () => ({
          parts: [],
          toolCalls: [],
          finishReason: EFinishReason.Stop,
          usage: { inputTokens: 10, outputTokens: 2, cacheReadTokens: 7, cacheWriteTokens: 1 },
        }),
      },
    })

    await model.step({
      ...BARE_STEP,
      call: { purpose: EModelPurpose.RotationBrief, threadId: THREAD },
    })

    const [call] = trace.named(ESpan.ModelCall)
    expect(call?.parent).toBeUndefined()
    expect(call?.fields).toMatchObject({
      purpose: EModelPurpose.RotationBrief,
      threadId: THREAD,
      provider: 'p',
      model: 'm',
      inputTokens: 10,
      outputTokens: 2,
      cacheReadTokens: 7,
      cacheWriteTokens: 1,
    })
  })

  it('keeps the usage a failed call reported before it failed', async () => {
    const trace = new RecordingTracer()
    const model = new TracedModel({
      trace,
      inner: {
        identity: { id: 'p', modelId: 'm' },
        step: async ({ onUsage }) => {
          onUsage?.({ inputTokens: 50, outputTokens: 1, cacheReadTokens: 40, cacheWriteTokens: 0 })
          throw new ModelStreamError({ message: 'overloaded' })
        },
      },
    })

    await expect(model.step(BARE_STEP)).rejects.toThrow('overloaded')

    const [call] = trace.named(ESpan.ModelCall)
    expect(call?.errorClass).toBe('ModelStreamError')
    expect(call?.fields).toMatchObject({
      purpose: EModelPurpose.Unspecified,
      inputTokens: 50,
      cacheReadTokens: 40,
    })
  })

  it('passes failover through to the wrapped model', async () => {
    const left = toAccountId('acct-1')
    const model = new TracedModel({
      trace: new RecordingTracer(),
      inner: {
        identity: { id: 'p', modelId: 'm' },
        step: async () => ({ parts: [], toolCalls: [], finishReason: EFinishReason.Stop }),
        failover: async () => ({ type: EFailover.Switched, left }),
      },
    })

    const result = await model.failover({
      failure: {
        kind: EProviderFailureKind.RateLimited,
        scope: EProviderFailureScope.Credential,
        retry: EProviderRetry.Never,
        message: 'rate limited',
      },
      tried: [],
    })

    expect(result).toEqual({ type: EFailover.Switched, left })
  })
})
