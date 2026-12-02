import { describe, expect, it } from 'bun:test'

import {
  EFinishReason,
  projectedEvents,
  toCallId,
  toRunId,
  type Assembled,
  ModelPort,
  type ModelStepResult,
  type ModelTraits,
  type ToolDeclaration,
} from '@dltech/atlas-core'

import type { ContextRelief } from '../context-relief'
import { EReliefOutcome } from '../context-relief'
import { ETurnStatus } from '../turn-outcome'
import { FakeTool, InMemoryAgentRecord, type InMemoryIntake } from '../../testing'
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

const turnWith = async (args: { atPercent: number; outcome: EReliefOutcome }) => {
  const model = new MeasuredModel([
    { text: 'looking at it', call: 'probe', inputTokens: 90, outputTokens: 5 },
    { text: 'the answer', inputTokens: 5, outputTokens: 1 },
  ])
  const percents: number[] = []
  const cursors: { record: InMemoryAgentRecord | undefined } = { record: undefined }
  const relief: ContextRelief = {
    atPercent: () => args.atPercent,
    relieve: async ({ threadId, percent }) => {
      percents.push(percent)
      if (args.outcome === EReliefOutcome.Rotated)
        await cursors.record?.append({
          threadId,
          runId: toRunId('relief-run'),
          drafts: [{ type: 'rotated', handoff: 'the brief of the work' }],
        })
      return args.outcome
    },
  }
  const rig = rigOf({
    script: [],
    model,
    tools: [new FakeTool('probe', 'the result')],
    window: projectedEvents,
    overrides: { contextRelief: relief },
  })
  cursors.record = rig.record
  const outcome = await rig.runner.say({ threadId: THREAD, text: LONG })
  return { outcome, model, percents, intake: rig.intake as InMemoryIntake }
}

const secondRequest = (model: MeasuredModel): string =>
  JSON.stringify(model.requests[1]?.assembled ?? {})

describe('the pre-step relief', () => {
  it('rotates once between two steps and carries the brief into the next step', async () => {
    const { outcome, model, percents } = await turnWith({
      atPercent: 85,
      outcome: EReliefOutcome.Rotated,
    })

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(percents).toHaveLength(1)
    expect(percents[0] ?? 0).toBeGreaterThanOrEqual(85)
    expect(model.requests).toHaveLength(2)
    expect(secondRequest(model)).toContain('the brief of the work')
    expect(secondRequest(model)).not.toContain(LONG)
  })

  it('proceeds with the assembled step when the relief holds', async () => {
    const { outcome, model, percents } = await turnWith({
      atPercent: 85,
      outcome: EReliefOutcome.Held,
    })

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(percents).toHaveLength(1)
    expect(model.requests).toHaveLength(2)
    expect(secondRequest(model)).toContain(LONG)
  })

  it('never relieves when the setting is zero', async () => {
    const { outcome, model, percents } = await turnWith({
      atPercent: 0,
      outcome: EReliefOutcome.Rotated,
    })

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(percents).toEqual([])
    expect(model.requests).toHaveLength(2)
  })
})
