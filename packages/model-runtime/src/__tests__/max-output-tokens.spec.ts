import { describe, expect, it } from 'bun:test'

import type { LanguageModelV4CallOptions, LanguageModelV4StreamPart } from '@ai-sdk/provider'
import { MockLanguageModelV4 } from 'ai/test'

import type { Assembled } from '@dltech/atlas-core'

import { AiSdkModelPort } from '../ai-sdk-model-port'

const assembled: Assembled = {
  system: [],
  messages: [
    {
      message: { role: 'user', content: [{ type: 'text', text: 'hi' }] },
      origin: { sessionId: 's', seq: 1 } as never,
    },
  ],
}

const PARTS: LanguageModelV4StreamPart[] = [
  { type: 'stream-start', warnings: [] },
  { type: 'text-start', id: 't' },
  { type: 'text-delta', id: 't', delta: 'hello' },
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

const recordingModel = (record: { options?: LanguageModelV4CallOptions }) =>
  new MockLanguageModelV4({
    doStream: async (options) => {
      record.options = options
      return {
        stream: new ReadableStream<LanguageModelV4StreamPart>({
          start(controller) {
            for (const part of PARTS) controller.enqueue(part)
            controller.close()
          },
        }),
      }
    },
  })

const streamOnce = async (port: AiSdkModelPort): Promise<void> => {
  await port.step({ assembled, tools: [], signal: new AbortController().signal })
}

describe('the max output tokens a port sends', () => {
  it('forwards maxOutputTokens to the model call', async () => {
    const record: { options?: LanguageModelV4CallOptions } = {}
    const port = new AiSdkModelPort({ model: recordingModel(record), maxOutputTokens: 4096 })

    await streamOnce(port)

    expect(record.options?.maxOutputTokens).toBe(4096)
  })

  it('sends no maxOutputTokens when the port sets none', async () => {
    const record: { options?: LanguageModelV4CallOptions } = {}
    const port = new AiSdkModelPort({ model: recordingModel(record) })

    await streamOnce(port)

    expect(record.options?.maxOutputTokens).toBeUndefined()
  })
})
