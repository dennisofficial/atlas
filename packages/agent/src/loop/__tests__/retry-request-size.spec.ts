import { describe, expect, it } from 'bun:test'

import { EFinishReason, ModelPort, requestSizeOf, type ModelStepResult } from '@dltech/atlas-core'

import { rigOf, sayDraft, THREAD } from '../../__tests__/exit-fixture'
import type { InMemoryIntake } from '../../testing'
import { ETurnStatus } from '../turn-outcome'

const LATE = `a message that arrived while the first attempt was failing ${'y'.repeat(400)}`

class GrownRetryModel extends ModelPort {
  readonly identity = { id: 'grown', modelId: 'grown-1' }
  readonly requestTotals: number[] = []
  private attempts = 0

  constructor(private readonly late: () => void) {
    super()
  }

  step: ModelPort['step'] = async ({ assembled, tools }) => {
    this.attempts += 1
    this.requestTotals.push(requestSizeOf({ assembled, tools }).total ?? 0)
    if (this.attempts === 1) {
      this.late()
      throw new Error('the connection dropped before the stream opened')
    }
    const result: ModelStepResult = {
      parts: [{ type: 'text', text: 'the answer' }],
      toolCalls: [],
      finishReason: EFinishReason.Stop,
      usage: { inputTokens: 12, outputTokens: 2 },
    }
    return result
  }
}

describe('the step reading after a retry', () => {
  it('records the request size of the attempt that succeeded', async () => {
    const holders: { intake: InMemoryIntake | undefined } = { intake: undefined }
    const model = new GrownRetryModel(() => {
      holders.intake?.enqueue({ drafts: [sayDraft(LATE)] })
    })
    const rig = rigOf({ script: [], model })
    holders.intake = rig.intake

    const outcome = await rig.runner.say({ threadId: THREAD, text: 'do the work' })

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(model.requestTotals).toHaveLength(2)
    expect(model.requestTotals[1] ?? 0).toBeGreaterThan(model.requestTotals[0] ?? 0)
    const recorded = rig.record
      .eventsOf(THREAD)
      .findLast((event) => event.type === 'assistant-said' && event.usage !== undefined)
    expect(recorded?.type === 'assistant-said' ? recorded.usage?.requestChars : undefined).toBe(
      model.requestTotals[1],
    )
  }, 20_000)
})
