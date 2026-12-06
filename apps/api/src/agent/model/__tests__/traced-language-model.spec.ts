import type {
  LanguageModelV4GenerateResult,
  LanguageModelV4StreamPart,
  LanguageModelV4Usage,
} from '@ai-sdk/provider'
import { EModelPurpose } from '@dltech/atlas-core'
import { ESpan } from '@dltech/atlas-observability'
import { RecordingTracer } from '@dltech/atlas-observability/testing'
import { MockLanguageModelV4, convertArrayToReadableStream } from 'ai/test'
import { describe, expect, it } from 'bun:test'

import { tracedLanguageModel } from '../traced-language-model'

const USAGE: LanguageModelV4Usage = {
  inputTokens: { total: 120, noCache: 20, cacheRead: 90, cacheWrite: 10 },
  outputTokens: { total: 7, text: 7, reasoning: 0 },
}

const GENERATED: LanguageModelV4GenerateResult = {
  content: [{ type: 'text', text: 'hi' }],
  finishReason: { unified: 'stop', raw: undefined },
  usage: USAGE,
  warnings: [],
}

const STREAMED: LanguageModelV4StreamPart[] = [
  { type: 'text-start', id: 't1' },
  { type: 'text-delta', id: 't1', delta: 'hi' },
  { type: 'text-end', id: 't1' },
  { type: 'finish', usage: USAGE, finishReason: { unified: 'stop', raw: undefined } },
]

const CALL_OPTIONS = {
  prompt: [{ role: 'user' as const, content: [{ type: 'text' as const, text: 'x' }] }],
}

class ProviderDown extends Error {}

const settled = () => new Promise((resolve) => setTimeout(resolve, 0))

const drained = async (stream: ReadableStream<LanguageModelV4StreamPart>) => {
  const parts: LanguageModelV4StreamPart[] = []
  for await (const part of stream) parts.push(part)
  return parts
}

const tracedOver = (model: MockLanguageModelV4) => {
  const tracer = new RecordingTracer()
  const traced = tracedLanguageModel({
    model,
    trace: tracer,
    call: { purpose: EModelPurpose.Naming },
    fields: { sessionId: 's-1' },
  })
  return { tracer, traced }
}

const TOKEN_FIELDS = {
  inputTokens: 120,
  outputTokens: 7,
  cacheReadTokens: 90,
  cacheWriteTokens: 10,
}

describe('tracedLanguageModel', () => {
  it('records one model.call span with purpose, provider, model and usage for a generate', async () => {
    const model = new MockLanguageModelV4({
      provider: 'anthropic',
      modelId: 'claude-haiku-4-5',
      doGenerate: async () => GENERATED,
    })
    const { tracer, traced } = tracedOver(model)

    const result = await traced.doGenerate(CALL_OPTIONS)

    expect(result).toBe(GENERATED)
    expect(traced.modelId).toBe('claude-haiku-4-5')
    const [span] = tracer.named(ESpan.ModelCall)
    expect(tracer.named(ESpan.ModelCall)).toHaveLength(1)
    expect(span?.ended).toBe(true)
    expect(span?.fields).toMatchObject({
      purpose: EModelPurpose.Naming,
      provider: 'anthropic',
      model: 'claude-haiku-4-5',
      sessionId: 's-1',
      ...TOKEN_FIELDS,
    })
  })

  it('records usage from the finish part and ends the span when the stream ends', async () => {
    const model = new MockLanguageModelV4({
      provider: 'openai',
      modelId: 'gpt-5-mini',
      doStream: async () => ({ stream: convertArrayToReadableStream(STREAMED) }),
    })
    const { tracer, traced } = tracedOver(model)

    const result = await traced.doStream(CALL_OPTIONS)
    const [open] = tracer.named(ESpan.ModelCall)
    expect(open?.ended).toBe(false)
    const parts = await drained(result.stream)
    await settled()

    expect(parts).toEqual(STREAMED)
    const [span] = tracer.named(ESpan.ModelCall)
    expect(span?.ended).toBe(true)
    expect(span?.errorClass).toBeUndefined()
    expect(span?.fields).toMatchObject({ provider: 'openai', model: 'gpt-5-mini', ...TOKEN_FIELDS })
  })

  it('records the error class and ends the span when generate fails', async () => {
    const model = new MockLanguageModelV4({
      doGenerate: async () => {
        throw new ProviderDown('down')
      },
    })
    const { tracer, traced } = tracedOver(model)

    await expect(traced.doGenerate(CALL_OPTIONS)).rejects.toBeInstanceOf(ProviderDown)

    const [span] = tracer.named(ESpan.ModelCall)
    expect(span?.ended).toBe(true)
    expect(span?.errorClass).toBe('ProviderDown')
  })

  it('records the error class when the stream fails midway', async () => {
    const failing = new ReadableStream<LanguageModelV4StreamPart>({
      start: (controller) => {
        controller.enqueue({ type: 'text-start', id: 't1' })
        controller.error(new ProviderDown('cut'))
      },
    })
    const model = new MockLanguageModelV4({ doStream: async () => ({ stream: failing }) })
    const { tracer, traced } = tracedOver(model)

    const result = await traced.doStream(CALL_OPTIONS)

    await expect(drained(result.stream)).rejects.toBeInstanceOf(ProviderDown)
    await settled()
    const [span] = tracer.named(ESpan.ModelCall)
    expect(span?.ended).toBe(true)
    expect(span?.errorClass).toBe('ProviderDown')
  })

  it('returns the model unchanged when no tracer is wired', () => {
    const model = new MockLanguageModelV4()

    const traced = tracedLanguageModel({
      model,
      trace: undefined,
      call: { purpose: EModelPurpose.DiagramRepair },
    })

    expect(traced).toBe(model)
  })

  it('ends the span when the caller aborts a stream it never reads', async () => {
    const silent = new ReadableStream<LanguageModelV4StreamPart>({ start: () => {} })
    const model = new MockLanguageModelV4({ doStream: async () => ({ stream: silent }) })
    const { tracer, traced } = tracedOver(model)
    const controller = new AbortController()

    await traced.doStream({ ...CALL_OPTIONS, abortSignal: controller.signal })
    controller.abort(new ProviderDown('stop'))
    await settled()

    const [span] = tracer.named(ESpan.ModelCall)
    expect(span?.ended).toBe(true)
    expect(span?.errorClass).toBe('ProviderDown')
  })

  it('ends the span when the consumer cancels the stream', async () => {
    const silent = new ReadableStream<LanguageModelV4StreamPart>({ start: () => {} })
    const model = new MockLanguageModelV4({ doStream: async () => ({ stream: silent }) })
    const { tracer, traced } = tracedOver(model)

    const result = await traced.doStream(CALL_OPTIONS)
    await result.stream.cancel()
    await settled()

    expect(tracer.named(ESpan.ModelCall)[0]?.ended).toBe(true)
  })
})
