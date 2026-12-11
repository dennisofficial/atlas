import { describe, expect, it } from 'bun:test'
import { z } from 'zod'

import { EEffort, type Message } from '@dltech/atlas-core'

import { runModelStream } from '../../ai-sdk-model-port'
import { createProviderModel } from '..'
import { prompt } from './dynamic-tools-fixtures'
import {
  FOLLOW_UP_STREAM,
  INTERLEAVED_BLOCKS,
  INTERLEAVED_STREAM,
  INTERLEAVED_TOOLS,
  sentBlockOf,
} from './interleaved-thinking-fixtures'
import { apiKey, fakeFetch, FakeCredentials } from './provider-fixtures'
import { replayedMessages, USER_TASK } from './replay-fixtures'

const PROVIDER = { id: 'anthropic', modelId: 'claude-opus-5-5' }

const wireSchema = z.object({
  messages: z.array(
    z.object({ role: z.string(), content: z.array(z.record(z.string(), z.unknown())) }),
  ),
})

describe('an anthropic step with thinking interleaved between parallel tool calls', () => {
  it('resends the latest assistant message with every block in its original order', async () => {
    const http = fakeFetch([{ body: INTERLEAVED_STREAM }, { body: FOLLOW_UP_STREAM }])
    const model = createProviderModel({
      ref: { providerId: PROVIDER.id, modelId: PROVIDER.modelId },
      credentials: new FakeCredentials([apiKey('sk-ant-1')]),
      effort: () => EEffort.High,
      fetch: http.fetch,
    })
    const step = (messages: readonly Message[]) =>
      runModelStream({
        model,
        prompt: prompt({ provider: PROVIDER.id, messages }),
        tools: INTERLEAVED_TOOLS,
        signal: new AbortController().signal,
      })

    const first = await step([USER_TASK])
    await step(replayedMessages({ step: first, provider: PROVIDER }))

    const sent = wireSchema.parse(http.requests[1]?.body).messages
    const assistant = sent.find((message) => message.role === 'assistant')
    expect(assistant?.content.map(sentBlockOf)).toEqual([...INTERLEAVED_BLOCKS])
  })
})
