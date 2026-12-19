import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import type { LanguageModelV4StreamPart } from '@ai-sdk/provider'
import * as otel from '@opentelemetry/api'
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks'
import {
  BasicTracerProvider,
  InMemorySpanExporter,
  SimpleSpanProcessor,
} from '@opentelemetry/sdk-trace-base'
import { registerTelemetry, type Telemetry } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { tool, type ToolSet } from 'ai'
import { z } from 'zod'

import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'

import { createAgent, redactSecrets, type Redact } from '../index'

const SECRET = 'correct-horse-battery-staple-42'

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

const failingTool: ToolSet = {
  fail: tool({
    description: 'fails with the token it was given',
    inputSchema: z.object({}),
    execute: async (): Promise<string> => {
      throw new Error(`command failed with token ${SECRET}`)
    },
  }),
}

const toolSteps: readonly ScriptedModelStep[] = [
  { calls: [{ callId: 'c1', name: 'fail', input: {} }] },
  { text: 'done' },
]

const redacted = redactSecrets({ values: [SECRET] })

const agentOf = (args: { redact?: Redact | undefined }) =>
  createAgent({
    model: new ScriptedModel([...toolSteps]),
    analytics: false,
    tools: failingTool,
    ...(args.redact === undefined ? {} : { redact: args.redact }),
  })

const spanText = (exporter: InMemorySpanExporter): string =>
  JSON.stringify(
    exporter.getFinishedSpans().map((span) => ({
      attributes: span.attributes,
      events: span.events,
      status: span.status,
    })),
  )

describe('OpenTelemetry spans with redaction', () => {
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

  const modelErrorAgentOf = (redact?: Redact) =>
    createAgent({
      model: new ScriptedModel([{ throws: new Error(`model refused: token ${SECRET}`) }]),
      analytics: false,
      ...(redact === undefined ? {} : { redact }),
    })

  test('keeps a model error secret out of the exported span', async () => {
    const agent = modelErrorAgentOf(redacted)

    await agent.send('go').catch(() => undefined)

    expect(spanText(exporter)).not.toContain(SECRET)
    expect(spanText(exporter)).toContain('[redacted]')
  })

  test('exports the model error message when no redactor is set', async () => {
    const agent = modelErrorAgentOf(undefined)

    await agent.send('go').catch(() => undefined)

    expect(spanText(exporter)).toContain(SECRET)
  })

  test('scrubs the exception event and the status message', async () => {
    const agent = modelErrorAgentOf(redacted)

    await agent.send('go').catch(() => undefined)

    const chat = exporter.getFinishedSpans().find((span) => span.name === 'chat')
    const exception = chat?.events.find((event) => event.name === 'exception')
    expect(chat?.status.code).toBe(otel.SpanStatusCode.ERROR)
    expect(JSON.stringify(chat?.status.message)).not.toContain(SECRET)
    expect(JSON.stringify(exception?.attributes)).not.toContain(SECRET)
    expect(exception?.attributes?.['exception.message']).toContain('[redacted]')
  })

  test('a thrown tool never puts its message on a span', async () => {
    const agent = agentOf({ redact: redacted })

    await agent.send('go')

    const toolSpan = exporter.getFinishedSpans().find((span) => span.name === 'execute_tool')
    expect(toolSpan?.attributes['atlas.outcome']).toBe('error')
    expect(JSON.stringify(toolSpan?.events)).not.toContain(SECRET)
    expect(spanText(exporter)).not.toContain(SECRET)
  })
})

describe('AI SDK telemetry with redaction', () => {
  const integration = (seen: { input: string[]; output: string[] }): Telemetry => ({
    onLanguageModelCallStart: (event) => {
      seen.input.push(
        JSON.stringify({ instructions: event.instructions, messages: event.messages }),
      )
    },
    onLanguageModelCallEnd: (event) => {
      seen.output.push(JSON.stringify(event.content))
    },
  })

  const agentWith = (args: {
    redact?: Redact | undefined
    seen: { input: string[]; output: string[] }
  }) =>
    createAgent({
      model: textModel(`the key is ${SECRET}`),
      analytics: false,
      telemetry: { integrations: [integration(args.seen)] },
      ...(args.redact === undefined ? {} : { redact: args.redact }),
    })

  test('records no model input or output when a redactor is set', async () => {
    const seen = { input: [] as string[], output: [] as string[] }
    const agent = agentWith({ redact: redacted, seen })

    await agent.send(`the key is ${SECRET}`)

    expect(seen.input.length).toBeGreaterThan(0)
    expect(seen.input.join('')).not.toContain(SECRET)
    expect(seen.output.join('')).not.toContain(SECRET)
  })

  test('records model input and output when no redactor is set', async () => {
    const seen = { input: [] as string[], output: [] as string[] }
    const agent = agentWith({ seen })

    await agent.send(`the key is ${SECRET}`)

    expect(seen.input.join('')).toContain(SECRET)
    expect(seen.output.join('')).toContain(SECRET)
  })

  test('records no model input through an integration that is registered globally', async () => {
    const globals = globalThis as unknown as {
      AI_SDK_TELEMETRY_INTEGRATIONS?: Telemetry[] | undefined
    }
    const saved = globals.AI_SDK_TELEMETRY_INTEGRATIONS
    const seen: string[] = []
    registerTelemetry({
      onLanguageModelCallStart: (event) => {
        seen.push(JSON.stringify(event.messages))
      },
    })
    try {
      const agent = createAgent({
        model: textModel(`the key is ${SECRET}`),
        analytics: false,
        redact: redacted,
      })

      await agent.send(`the key is ${SECRET}`)

      expect(seen.length).toBeGreaterThan(0)
      expect(seen.join('')).not.toContain(SECRET)
    } finally {
      globals.AI_SDK_TELEMETRY_INTEGRATIONS = saved
    }
  })
})
