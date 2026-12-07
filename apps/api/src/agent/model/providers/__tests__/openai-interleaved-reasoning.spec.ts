import { describe, expect, it } from 'bun:test'

import { EEffort, type Message } from '@dltech/atlas-core'

import { runModelStream } from '../../ai-sdk-model-port'
import { createProviderModel } from '..'
import { oauth, prompt } from './dynamic-tools-fixtures'
import {
  EXPECTED_ORDER,
  FOLLOW_UP_STREAM,
  INTERLEAVED_STREAM,
  INTERLEAVED_TOOLS,
  sentItemOf,
  wireInputSchema,
} from './openai-interleaved-reasoning-fixtures'
import { fakeFetch, FakeCredentials } from './provider-fixtures'
import { replayedMessages, USER_TASK } from './replay-fixtures'

const PROVIDER = { id: 'openai', modelId: 'gpt-5.6' }

describe('an openai step with reasoning interleaved between parallel function calls', () => {
  it('resends every reasoning item and function call in its original order', async () => {
    const http = fakeFetch([{ body: INTERLEAVED_STREAM }, { body: FOLLOW_UP_STREAM }])
    const model = createProviderModel({
      ref: { providerId: PROVIDER.id, modelId: PROVIDER.modelId },
      credentials: new FakeCredentials([oauth()]),
      effort: () => EEffort.High,
      fetch: http.fetch,
    })
    const step = (messages: readonly Message[]) =>
      runModelStream({
        model,
        prompt: prompt({ messages }),
        tools: INTERLEAVED_TOOLS,
        signal: new AbortController().signal,
      })

    const first = await step([USER_TASK])
    await step(replayedMessages({ step: first, provider: PROVIDER }))

    const sent = wireInputSchema.parse(http.requests[1]?.body).input
    const replayed = sent.flatMap((item) => {
      const projected = sentItemOf(item)
      return projected === undefined ? [] : [projected]
    })
    expect(replayed).toEqual([...EXPECTED_ORDER])
  })
})
