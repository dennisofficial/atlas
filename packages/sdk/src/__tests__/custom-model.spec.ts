import { describe, expect, test } from 'bun:test'

import type { LanguageModelV4StreamPart } from '@ai-sdk/provider'
import { MockLanguageModelV4 } from 'ai/test'

import { toEventId, type Assembled } from '@dltech/atlas-core'
import { ETurnStatus } from '@dltech/atlas-agent'
import { ProductAnalytics, type ProductAnalyticsProperties } from '@dltech/atlas-observability'

import { createAgent } from '../index'
import { SwitchableModelPort } from '../switchable-model'
import type { ModelAnswer } from '../types'

type Captured = { userId: string; event: string; properties?: ProductAnalyticsProperties }

class FakeAnalytics extends ProductAnalytics {
  readonly captured: Captured[] = []

  capture(args: Captured): void {
    this.captured.push(args)
  }

  async flush(): Promise<void> {}
}

const streamOf = (text: string): ReadableStream<LanguageModelV4StreamPart> =>
  new ReadableStream<LanguageModelV4StreamPart>({
    start(controller) {
      const parts: LanguageModelV4StreamPart[] = [
        { type: 'stream-start', warnings: [] },
        { type: 'text-start', id: 't' },
        { type: 'text-delta', id: 't', delta: text },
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
      for (const part of parts) controller.enqueue(part)
      controller.close()
    },
  })

const customModel = (text: string): MockLanguageModelV4 =>
  new MockLanguageModelV4({ doStream: async () => ({ stream: streamOf(text) }) })

const assembled: Assembled = {
  system: [],
  messages: [
    {
      message: { role: 'user', content: [{ type: 'text', text: 'hi' }] },
      origin: { eventId: toEventId('e1'), seq: 1 },
    },
  ],
}

describe('a custom AI SDK model', () => {
  test('runs a turn and its text arrives', async () => {
    const agent = createAgent({ model: customModel('custom reply') })
    const deltas: string[] = []
    agent.on('chunk', (event) => {
      if (event.chunk.type === 'text-delta') deltas.push(event.chunk.text)
    })

    const outcome = await agent.send('hi')

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(deltas.join('')).toBe('custom reply')
    expect(await agent.lastText()).toBe('custom reply')
  })

  test('its provider and model id name the turn ended analytics', async () => {
    const sink = new FakeAnalytics()
    const agent = createAgent({ model: customModel('done'), analytics: sink })

    await agent.send('go')

    const ended = sink.captured.at(-1)
    expect(ended?.event).toBe('sdk turn ended')
    expect(ended?.properties).toMatchObject({
      providerId: 'mock-provider',
      modelId: 'mock-model-id',
    })
  })
})

describe('switching between AI SDK models', () => {
  test('a function moves between two AI SDK models between turns', async () => {
    let answer: ModelAnswer = customModel('first reply')
    const model = new SwitchableModelPort(() => answer)
    const signal = new AbortController().signal

    const first = await model.step({ assembled, tools: [], signal })
    answer = customModel('second reply')
    const second = await model.step({ assembled, tools: [], signal })

    expect(first.parts).toEqual([{ type: 'text', text: 'first reply' }])
    expect(second.parts).toEqual([{ type: 'text', text: 'second reply' }])
    expect(model.identity).toEqual({ id: 'mock-provider', modelId: 'mock-model-id' })
  })

  test('the same custom model object reuses its port', async () => {
    const model = customModel('reply')
    const switchable = new SwitchableModelPort(() => model)

    const one = await switchable.resolve()
    const two = await switchable.resolve()

    expect(one).toBe(two)
  })
})
