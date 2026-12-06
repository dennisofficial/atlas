import { describe, expect, it } from 'bun:test'

import { EModelPurpose, toRunId, toThreadId } from '@dltech/atlas-core'
import { ESpan } from '@dltech/atlas-observability'
import { RecordingTracer } from '@dltech/atlas-observability/testing'
import { EMPTY_CREW } from '@dltech/atlas-plugin-sdk'

import type { HeldSessionDeps } from '../held-session-deps'
import { pluginPodContextOf } from '../plugin-pod'
import type { SessionRuntime } from '../ports'
import type { SessionRecord } from '../record/record-adapter'

const contextOf = (trace: RecordingTracer) =>
  pluginPodContextOf({
    deps: {
      sessionId: 'session-1',
      ids: { nextRunId: () => toRunId('run-1') },
      bus: {},
    } as unknown as HeldSessionDeps,
    runtime: { launchDirectory: '/work', trace } as unknown as SessionRuntime,
    record: {} as unknown as SessionRecord,
    threadId: toThreadId('thread-1'),
    signal: new AbortController().signal,
    crew: EMPTY_CREW,
  })

describe('pluginPodContextOf modelCalls', () => {
  it('records one model.call span with the purpose, model and reported usage', async () => {
    const trace = new RecordingTracer()
    const ctx = contextOf(trace)

    const result = await ctx.modelCalls?.traced({
      call: { purpose: EModelPurpose.ImageGeneration, threadId: toThreadId('thread-1') },
      provider: 'gateway',
      model: 'google/gemini-3.1-flash-image',
      run: async (report) => {
        report({ inputTokens: 12, outputTokens: 34 })
        return 'drawn'
      },
    })

    expect(result).toBe('drawn')
    const [span] = trace.named(ESpan.ModelCall)
    expect(span?.fields).toMatchObject({
      purpose: EModelPurpose.ImageGeneration,
      provider: 'gateway',
      model: 'google/gemini-3.1-flash-image',
      threadId: toThreadId('thread-1'),
      inputTokens: 12,
      outputTokens: 34,
    })
    expect(span?.ended).toBe(true)
  })
})
