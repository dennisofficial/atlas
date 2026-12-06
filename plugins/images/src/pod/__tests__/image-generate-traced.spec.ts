import { describe, expect, it } from 'bun:test'

import { EAuthProvider, EModelPurpose, toThreadId, type ModelCallTag } from '@dltech/atlas-core'
import type { PodModelCalls } from '@dltech/atlas-plugin-sdk'

import type { GenerateOutcome, generateWithGateway } from '../generate'
import { invoke, liveOutcomeOf, pngOf, rigOf, toolOf } from './rig'

type Traced = { call: ModelCallTag; provider: string; model: string; reported: unknown[] }

const recordingModelCalls = (traced: Traced[]): PodModelCalls => ({
  traced: async (args) => {
    const entry: Traced = {
      call: args.call,
      provider: args.provider,
      model: args.model,
      reported: [],
    }
    traced.push(entry)
    return await args.run((usage) => entry.reported.push(usage))
  },
})

describe('ImageGenerateTool model calls', () => {
  it('runs the gateway call inside one traced image-generation call with its usage', async () => {
    const traced: Traced[] = []
    const bytes = pngOf({ width: 64, height: 64 })
    const generate: typeof generateWithGateway = async (args): Promise<GenerateOutcome> => {
      args.report?.({ inputTokens: 21, outputTokens: 1290 })
      return { ok: true, bytes, mediaType: 'image/png' }
    }
    const tool = toolOf({
      rig: rigOf({ modelCalls: recordingModelCalls(traced) }),
      deps: { generate },
    })

    liveOutcomeOf(await invoke(tool, { prompt: 'a lighthouse', model: 'microsoft/mai-image-2.7' }))

    expect(traced).toEqual([
      {
        call: { purpose: EModelPurpose.ImageGeneration, threadId: toThreadId('thr_1') },
        provider: EAuthProvider.Gateway,
        model: 'microsoft/mai-image-2.7',
        reported: [{ inputTokens: 21, outputTokens: 1290 }],
      },
    ])
  })

  it('still generates when the pod offers no model-call tracing', async () => {
    const bytes = pngOf({ width: 64, height: 64 })
    const tool = toolOf({
      rig: rigOf(),
      deps: { generate: async () => ({ ok: true, bytes, mediaType: 'image/png' }) },
    })

    expect((await invoke(tool, { prompt: 'a lighthouse' })).ok).toBe(true)
  })
})
