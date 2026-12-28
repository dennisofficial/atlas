import { describe, expect, it } from 'bun:test'

import {
  ECompactionAnchor,
  EFinishReason,
  EReliefDecision,
  ModelPort,
  projectedEvents,
  toCallId,
  toRunId,
  type Assembled,
  type ModelStepResult,
  type ModelTraits,
  type ReliefChoice,
  type ToolDeclaration,
} from '@dltech/atlas-core'

import type { ContextRelief } from '../context-relief'
import { EReliefOutcome } from '../context-relief'
import { ETurnStatus } from '../turn-outcome'
import { FakeTool } from '../../testing'
import { rigOf, THREAD } from '../../__tests__/exit-fixture'

type Step = { text: string; call?: string; inputTokens: number; outputTokens: number }

class MeasuredModel extends ModelPort {
  readonly identity = { id: 'measured', modelId: 'measured-1' }
  readonly requests: { assembled: Assembled; tools: readonly ToolDeclaration[] }[] = []
  private cursor = 0

  constructor(private readonly steps: readonly Step[]) {
    super()
  }

  override traits = (): ModelTraits => ({ contextWindow: 100 })

  step: ModelPort['step'] = async ({ assembled, tools }) => {
    this.requests.push({ assembled, tools })
    const step = this.steps[this.cursor]
    this.cursor += 1
    if (step === undefined) throw new Error('the measured model ran out of steps')
    const result: ModelStepResult = {
      parts: [{ type: 'text', text: step.text }],
      toolCalls:
        step.call === undefined
          ? []
          : [{ callId: toCallId(`call-${this.cursor}`), name: step.call, input: {} }],
      finishReason: step.call === undefined ? EFinishReason.Stop : EFinishReason.ToolCalls,
      usage: { inputTokens: step.inputTokens, outputTokens: step.outputTokens },
    }
    return result
  }
}

const LONG = 'x'.repeat(4_000)
const HOLD: ReliefChoice = { kind: EReliefDecision.Hold }
const SUMMARY = 'the handoff summary of the long request'

const turnWithSummary = async () => {
  const model = new MeasuredModel([
    { text: 'looking at it', call: 'probe', inputTokens: 90, outputTokens: 5 },
    { text: 'the answer', inputTokens: 5, outputTokens: 1 },
  ])
  const waits: boolean[] = []
  const landed: boolean[] = []
  const cursor = { written: false }
  let writeSummary: () => Promise<void> = async () => undefined
  const relief: ContextRelief = {
    beforeStep: async ({ projected, window, wait }) => {
      waits.push(wait)
      if (cursor.written || projected === null || projected < window * 0.9) {
        landed.push(false)
        return false
      }
      cursor.written = true
      await writeSummary()
      landed.push(true)
      return true
    },
    decide: () => HOLD,
    relieve: async () => EReliefOutcome.Held,
  }
  const rig = rigOf({
    script: [],
    model,
    tools: [new FakeTool('probe', 'the result')],
    window: projectedEvents,
    overrides: { contextRelief: relief },
  })
  writeSummary = async () => {
    const events = rig.record.eventsOf(THREAD)
    const lastMessage = events.findLast((event) => event.type === 'user-said')
    if (lastMessage === undefined) return
    await rig.record.append({
      threadId: THREAD,
      runId: toRunId('run-summary'),
      drafts: [
        {
          type: 'history-compacted',
          anchor: ECompactionAnchor.Prefix,
          fromSeq: 1,
          throughSeq: lastMessage.seq,
          summary: SUMMARY,
          replaced: lastMessage.seq,
        },
      ],
    })
  }
  const outcome = await rig.runner.say({ threadId: THREAD, text: LONG })
  return { outcome, model, waits, landed }
}

const sent = (model: MeasuredModel, index: number): string =>
  JSON.stringify(model.requests[index]?.assembled ?? {})

describe('the summary the step waits for', () => {
  it('re-assembles the step with the summary in it and sends once', async () => {
    const { outcome, model, waits, landed } = await turnWithSummary()

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(landed.filter((one) => one)).toHaveLength(1)
    expect(waits).toEqual([true, true, false])
    expect(model.requests).toHaveLength(2)
    expect(sent(model, 0)).toContain(LONG)
    expect(sent(model, 1)).toContain(SUMMARY)
    expect(sent(model, 1)).not.toContain(LONG)
    expect(sent(model, 1)).toContain('the result')
  })

  it('sends the request it assembled when no summary lands during the wait', async () => {
    const model = new MeasuredModel([{ text: 'looking at it', inputTokens: 90, outputTokens: 5 }])
    const waits: boolean[] = []
    const rig = rigOf({
      script: [],
      model,
      window: projectedEvents,
      overrides: {
        contextRelief: {
          beforeStep: async ({ wait }) => {
            waits.push(wait)
            return false
          },
          decide: () => HOLD,
          relieve: async () => EReliefOutcome.Held,
        },
      },
    })

    const outcome = await rig.runner.say({ threadId: THREAD, text: LONG })

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(waits).toEqual([true])
    expect(model.requests).toHaveLength(1)
    expect(sent(model, 0)).toContain(LONG)
  })
})
