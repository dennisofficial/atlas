import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import * as otel from '@opentelemetry/api'
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks'
import {
  BasicTracerProvider,
  InMemorySpanExporter,
  SimpleSpanProcessor,
} from '@opentelemetry/sdk-trace-base'

import { ESpan, ESpanMark, ESpanOutcome, type SpanFields } from '../../trace/trace.port'
import { OtelTracer } from '../otel-tracer'

const exporter = new InMemorySpanExporter()
const provider = new BasicTracerProvider({
  spanProcessors: [new SimpleSpanProcessor(exporter)],
})

const attributesOf = (name: string) => {
  const span = exporter.getFinishedSpans().find((candidate) => candidate.name === name)
  return span?.attributes ?? {}
}

const tracer = () => new OtelTracer({ api: otel, agentName: 'lotus' })

beforeEach(() => {
  exporter.reset()
  otel.trace.setGlobalTracerProvider(provider)
  otel.context.setGlobalContextManager(new AsyncLocalStorageContextManager())
})

afterEach(() => {
  otel.trace.disable()
  otel.context.disable()
})

describe('OtelTracer', () => {
  test('maps a turn to an invoke_agent span with GenAI attributes', async () => {
    await tracer().span({
      name: ESpan.Turn,
      root: true,
      fields: { threadId: 'thread-1' as SpanFields['threadId'], provider: 'gateway', model: 'a/b' },
      run: async (span) => {
        span.set({ runId: 'run-1' as SpanFields['runId'], status: 'completed' })
      },
    })

    expect(attributesOf('invoke_agent')).toMatchObject({
      'gen_ai.operation.name': 'invoke_agent',
      'gen_ai.agent.name': 'lotus',
      'gen_ai.agent.id': 'thread-1',
      'gen_ai.conversation.id': 'thread-1',
      'gen_ai.provider.name': 'gateway',
      'gen_ai.request.model': 'a/b',
      'atlas.status': 'completed',
    })
  })

  test('maps a model call to a chat span under the turn', async () => {
    const tracerUnderTest = tracer()
    const runId = 'run-1' as SpanFields['runId']
    await tracerUnderTest.span({
      name: ESpan.Turn,
      root: true,
      fields: { threadId: 'thread-1' as SpanFields['threadId'] },
      run: async () => {
        await tracerUnderTest.span({
          name: ESpan.ModelCall,
          fields: {
            runId,
            provider: 'gateway',
            model: 'a/b',
            step: 1,
            inputTokens: 10,
            outputTokens: 4,
            cacheReadTokens: 6,
            finishReason: 'stop',
          },
          run: async (span) => {
            span.mark(ESpanMark.FirstChunk)
          },
        })
      },
    })

    const chat = exporter.getFinishedSpans().find((span) => span.name === 'chat')
    const turn = exporter.getFinishedSpans().find((span) => span.name === 'invoke_agent')

    expect(chat?.attributes).toMatchObject({
      'gen_ai.operation.name': 'chat',
      'gen_ai.provider.name': 'gateway',
      'gen_ai.request.model': 'a/b',
      'gen_ai.usage.input_tokens': 10,
      'gen_ai.usage.output_tokens': 4,
      'gen_ai.usage.cache_read.input_tokens': 6,
    })
    expect(chat?.attributes['gen_ai.response.finish_reasons']).toEqual(['stop'])
    expect(chat?.attributes['atlas.first_chunk_ms']).toBeNumber()
    expect(chat?.spanContext().traceId).toBe(turn?.spanContext().traceId)
  })

  test('keeps the first time a mark was set', async () => {
    await tracer().span({
      name: ESpan.ModelCall,
      fields: {
        runId: 'run-1' as SpanFields['runId'],
        provider: 'gateway',
        model: 'a/b',
      },
      run: async (span) => {
        span.mark(ESpanMark.FirstChunk)
        await new Promise((resolve) => setTimeout(resolve, 25))
        span.mark(ESpanMark.FirstChunk)
      },
    })

    const chat = exporter.getFinishedSpans().find((span) => span.name === 'chat')
    expect(chat?.attributes['atlas.first_chunk_ms']).toBeLessThan(20)
  })

  test('maps a tool call to an execute_tool span with its name and call id', async () => {
    await tracer().span({
      name: ESpan.Tool,
      fields: {
        threadId: 'thread-1' as SpanFields['threadId'],
        tool: 'read_file',
        callId: 'call-1' as SpanFields['callId'],
        outcome: ESpanOutcome.Ok,
      },
      run: async () => {},
    })

    expect(attributesOf('execute_tool')).toMatchObject({
      'gen_ai.operation.name': 'execute_tool',
      'gen_ai.tool.name': 'read_file',
      'gen_ai.tool.call.id': 'call-1',
      'gen_ai.conversation.id': 'thread-1',
      'atlas.outcome': 'ok',
    })
  })

  test('opens a turn as a root span even inside another trace', async () => {
    await otel.trace.getTracer('outer').startActiveSpan('outer', async (outer) => {
      await tracer().span({
        name: ESpan.Turn,
        root: true,
        fields: { threadId: 'thread-1' as SpanFields['threadId'] },
        run: async () => {},
      })
      outer.end()
    })

    const turn = exporter.getFinishedSpans().find((span) => span.name === 'invoke_agent')
    const outer = exporter.getFinishedSpans().find((span) => span.name === 'outer')
    expect(turn?.spanContext().traceId).not.toBe(outer?.spanContext().traceId)
  })

  test('scrubs the exception message, the stack trace and the status message', async () => {
    const failure = new Error('token sk-abcdefghijklmnopqrstuvwxyz012345 leaked')
    const scrubbing = new OtelTracer({
      api: otel,
      scrub: (text) => text.replace(/sk-[A-Za-z0-9]+/g, '[redacted]'),
    })

    await expect(
      scrubbing.span({
        name: ESpan.Turn,
        root: true,
        run: async () => {
          throw failure
        },
      }),
    ).rejects.toThrow('leaked')

    const turn = exporter.getFinishedSpans().find((span) => span.name === 'invoke_agent')
    const exception = turn?.events.find((event) => event.name === 'exception')
    expect(JSON.stringify(turn?.events)).not.toContain('sk-abcdefghijklmnopqrstuvwxyz012345')
    expect(exception?.attributes?.['exception.message']).toBe('token [redacted] leaked')
    expect(turn?.status.message).toBe('token [redacted] leaked')
  })

  test('scrubs a string attribute', async () => {
    const scrubbing = new OtelTracer({
      api: otel,
      agentName: 'sk-abcdefghijklmnopqrstuvwxyz012345',
      scrub: (text) => text.replace(/sk-[A-Za-z0-9]+/g, '[redacted]'),
    })

    await scrubbing.span({
      name: ESpan.Turn,
      root: true,
      run: async () => {},
    })

    expect(attributesOf('invoke_agent')['gen_ai.agent.name']).toBe('[redacted]')
  })

  test('records an error and marks the span as failed', async () => {
    const failure = new Error('model refused')
    await expect(
      tracer().span({
        name: ESpan.Turn,
        root: true,
        fields: { threadId: 'thread-1' as SpanFields['threadId'] },
        run: async () => {
          throw failure
        },
      }),
    ).rejects.toThrow('model refused')

    const turn = exporter.getFinishedSpans().find((span) => span.name === 'invoke_agent')
    expect(turn?.status.code).toBe(otel.SpanStatusCode.ERROR)
    expect(turn?.events.map((event) => event.name)).toContain('exception')
  })

  test('runs without a span for a span name it does not map', async () => {
    const result = await tracer().span({
      name: ESpan.RecordAppend,
      run: async () => 'kept',
    })

    expect(result).toBe('kept')
    expect(exporter.getFinishedSpans()).toEqual([])
  })
})
