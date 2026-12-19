import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import type { LanguageModelV4StreamPart } from '@ai-sdk/provider'
import * as otel from '@opentelemetry/api'
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks'
import {
  BasicTracerProvider,
  InMemorySpanExporter,
  SimpleSpanProcessor,
} from '@opentelemetry/sdk-trace-base'
import type { Telemetry } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { z } from 'zod'

import { EToolEffect, SchemaTool, TAKES_NO_PATHS, type ToolOutcome } from '@dltech/atlas-core'
import { ETurnStatus } from '@dltech/atlas-agent'

import { createAgent } from '../index'
import { ESpendSource } from '../spend-ledger'
import { SwitchableModelPort } from '../switchable-model'

const emptySchema = z.object({}).strict()

const usage = {
  inputTokens: { total: 12, noCache: 12, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 3, text: 3, reasoning: 0 },
}

const streamOf = (
  parts: readonly LanguageModelV4StreamPart[],
): ReadableStream<LanguageModelV4StreamPart> =>
  new ReadableStream<LanguageModelV4StreamPart>({
    start(controller) {
      for (const part of parts) controller.enqueue(part)
      controller.close()
    },
  })

const textModel = (text: string): MockLanguageModelV4 =>
  new MockLanguageModelV4({
    provider: 'gateway',
    modelId: 'anthropic/claude-opus-4.5',
    doStream: async () => ({
      stream: streamOf([
        { type: 'stream-start', warnings: [] },
        { type: 'text-start', id: 't' },
        { type: 'text-delta', id: 't', delta: text },
        { type: 'text-end', id: 't' },
        { type: 'finish', finishReason: { unified: 'stop', raw: 'stop' }, usage },
      ]),
    }),
  })

class EchoTool extends SchemaTool<typeof emptySchema> {
  readonly name = 'echo'
  readonly description = 'echo'
  readonly effect = EToolEffect.Read
  readonly inputSchema = emptySchema
  override readonly pathFields = TAKES_NO_PATHS

  protected override async run(): Promise<ToolOutcome> {
    return { ok: true, output: 'echoed', modelText: 'echoed' }
  }
}

const toolCallModel = (): MockLanguageModelV4 => {
  let calls = 0
  return new MockLanguageModelV4({
    provider: 'gateway',
    modelId: 'anthropic/claude-opus-4.5',
    doStream: async () => {
      calls += 1
      return {
        stream: streamOf(
          calls === 1
            ? [
                { type: 'stream-start', warnings: [] },
                { type: 'tool-call', toolCallId: 'call-1', toolName: 'echo', input: '{}' },
                {
                  type: 'finish',
                  finishReason: { unified: 'tool-calls', raw: 'tool_calls' },
                  usage,
                },
              ]
            : [
                { type: 'stream-start', warnings: [] },
                { type: 'text-start', id: 't' },
                { type: 'text-delta', id: 't', delta: 'done' },
                { type: 'text-end', id: 't' },
                { type: 'finish', finishReason: { unified: 'stop', raw: 'stop' }, usage },
              ],
        ),
      }
    },
  })
}

describe('a gateway model id', () => {
  test('resolves a model string through the AI SDK gateway provider', async () => {
    const port = await new SwitchableModelPort(() => 'anthropic/claude-opus-4.5').resolve()

    expect(port.identity).toEqual({ id: 'gateway', modelId: 'anthropic/claude-opus-4.5' })
    expect(port.traits?.().contextWindow).toBeGreaterThan(0)
    expect(port.traits?.().cost?.inputPerMillion).toBeGreaterThan(0)
  })

  test('resolves a factory that returns a model string', async () => {
    const port = await new SwitchableModelPort(() => 'openai/gpt-5.1').resolve()

    expect(port.identity).toEqual({ id: 'gateway', modelId: 'openai/gpt-5.1' })
  })

  test('creates an agent from a model string without touching the network', () => {
    const agent = createAgent({ model: 'anthropic/claude-opus-4.5' })

    expect(agent).toBeDefined()
  })

  test('runs a turn through the gateway with a model string', async () => {
    const original = globalThis.fetch
    const originalKey = process.env.AI_GATEWAY_API_KEY
    const requests: string[] = []
    process.env.AI_GATEWAY_API_KEY = 'test-key'
    globalThis.fetch = (async (input) => {
      requests.push(String(input))
      return new Response(
        [
          { type: 'stream-start', warnings: [] },
          { type: 'text-start', id: 't' },
          { type: 'text-delta', id: 't', delta: 'hello from gateway' },
          { type: 'text-end', id: 't' },
          {
            type: 'finish',
            finishReason: { unified: 'stop', raw: 'stop' },
            usage: { inputTokens: { total: 4 }, outputTokens: { total: 3 } },
            providerMetadata: { gateway: { generationId: 'gen_1', cost: 0.0009 } },
          },
        ]
          .map((part) => `data: ${JSON.stringify(part)}\n\n`)
          .join(''),
        { status: 200, headers: { 'content-type': 'text/event-stream' } },
      )
    }) as typeof fetch
    try {
      const agent = createAgent({ model: 'anthropic/claude-opus-4.5' })

      const outcome = await agent.send('hi')

      expect(outcome.status).toBe(ETurnStatus.Completed)
      expect(outcome.text).toBe('hello from gateway')
      expect(outcome.spend).toMatchObject({ costUsd: 0.0009, source: ESpendSource.Gateway })
      expect(requests[0]).toContain('ai-gateway.vercel.sh')
    } finally {
      globalThis.fetch = original
      if (originalKey === undefined) delete process.env.AI_GATEWAY_API_KEY
      else process.env.AI_GATEWAY_API_KEY = originalKey
    }
  })
})

describe('provider options', () => {
  test('reaches the model call and keeps the thread cache key', async () => {
    const model = textModel('hello')
    const agent = createAgent({
      model,
      providerOptions: { gateway: { user: 'user-1', tags: ['beta', 'chat'] } },
    })

    await agent.send('hi')

    expect(model.doStreamCalls[0]?.providerOptions).toMatchObject({
      gateway: { user: 'user-1', tags: ['beta', 'chat'], sessionId: 'main' },
    })
  })
})

describe('AI SDK telemetry', () => {
  test('passes a telemetry integration through to the model call', async () => {
    const calls: string[] = []
    const integration: Telemetry = {
      onStart: () => {
        calls.push('start')
      },
      onLanguageModelCallStart: () => {
        calls.push('model-start')
      },
      onEnd: () => {
        calls.push('end')
      },
    }
    const agent = createAgent({
      model: textModel('hello'),
      telemetry: { integrations: [integration] },
    })

    await agent.send('hi')

    expect(calls).toContain('model-start')
    expect(calls).toContain('end')
  })
})

describe('OpenTelemetry spans', () => {
  const exporter = new InMemorySpanExporter()
  const provider = new BasicTracerProvider({
    spanProcessors: [new SimpleSpanProcessor(exporter)],
  })

  beforeEach(() => {
    exporter.reset()
    otel.trace.setGlobalTracerProvider(provider)
    otel.context.setGlobalContextManager(new AsyncLocalStorageContextManager())
  })

  afterEach(() => {
    otel.trace.disable()
    otel.context.disable()
  })

  const names = () => exporter.getFinishedSpans().map((span) => span.name)

  test('emits invoke_agent, chat and execute_tool spans for one turn', async () => {
    const agent = createAgent({
      model: toolCallModel(),
      tools: [new EchoTool()],
      otel: { agentName: 'triage-agent' },
      threadId: 'thread-7',
    })

    const outcome = await agent.send('echo something')

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(names()).toContain('invoke_agent')
    expect(names()).toContain('chat')
    expect(names()).toContain('execute_tool')
    const turn = exporter.getFinishedSpans().find((span) => span.name === 'invoke_agent')
    expect(turn?.attributes['gen_ai.agent.name']).toBe('triage-agent')
    expect(turn?.attributes['gen_ai.conversation.id']).toBe('thread-7')
  })

  test('emits no spans when otel is false', async () => {
    const agent = createAgent({ model: textModel('hello'), otel: false })

    await agent.send('hi')

    expect(names()).toEqual([])
  })
})
