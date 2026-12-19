import { describe, expect, test } from 'bun:test'

import type { LanguageModelV4StreamPart } from '@ai-sdk/provider'
import type { Telemetry } from 'ai'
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

const answer: LanguageModelV4StreamPart[] = [
  { type: 'stream-start', warnings: [] },
  { type: 'text-start', id: 't' },
  { type: 'text-delta', id: 't', delta: 'done' },
  { type: 'text-end', id: 't' },
  {
    type: 'finish',
    finishReason: { unified: 'stop', raw: 'stop' },
    usage: {
      inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
      outputTokens: { total: 1, text: 1, reasoning: 0 },
    },
  },
]

const answering = (): ReadableStream<LanguageModelV4StreamPart> =>
  new ReadableStream<LanguageModelV4StreamPart>({
    start(controller) {
      for (const part of answer) controller.enqueue(part)
      controller.close()
    },
  })

const modelOf = () =>
  new MockLanguageModelV4({
    provider: 'gateway',
    modelId: 'anthropic/claude-opus-4.5',
    doStream: async () => ({ stream: answering() }),
  })

const step = (port: AiSdkModelPort, requestOptions?: Assembled['requestOptions']) =>
  port.step({
    assembled: { ...assembled, ...(requestOptions === undefined ? {} : { requestOptions }) },
    tools: [],
    signal: new AbortController().signal,
  })

describe('AiSdkModelPort provider options', () => {
  test('sends the configured options and lets the request keep its cache key', async () => {
    const model = modelOf()
    const port = new AiSdkModelPort({
      model,
      providerOptions: { gateway: { user: 'user-1', tags: ['beta'] } },
    })

    await step(port, { gateway: { sessionId: 'thread-1' } })

    expect(model.doStreamCalls[0]?.providerOptions).toEqual({
      gateway: { user: 'user-1', tags: ['beta'], sessionId: 'thread-1' },
    })
  })

  test('sends no provider options when neither layer sets one', async () => {
    const model = modelOf()

    await step(new AiSdkModelPort({ model }))

    expect(model.doStreamCalls[0]?.providerOptions).toBeUndefined()
  })
})

describe('AiSdkModelPort telemetry', () => {
  test('passes the telemetry integration to the model call', async () => {
    const calls: string[] = []
    const integration: Telemetry = {
      onLanguageModelCallStart: () => {
        calls.push('model-start')
      },
    }
    const port = new AiSdkModelPort({
      model: modelOf(),
      telemetry: { integrations: [integration] },
    })

    await step(port)

    expect(calls).toEqual(['model-start'])
  })
})
