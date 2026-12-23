import { describe, expect, it } from 'bun:test'

import {
  EFinishReason,
  EReliefDecision,
  EReliefTrigger,
  projectedEvents,
  toCallId,
  toRunId,
  type Assembled,
  ModelPort,
  type ModelStepResult,
  type ModelTraits,
  type ReliefChoice,
  type ToolDeclaration,
} from '@dltech/atlas-core'

import type { ContextRelief } from '../context-relief'
import { EReliefOutcome } from '../context-relief'
import { PauseSignal } from '../pause-signal'
import { ETurnStatus } from '../turn-outcome'
import { FakeTool, type InMemoryAgentRecord } from '../../testing'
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

class CountingPause extends PauseSignal {
  settles = 0
  override beginStepSettle(): () => void {
    this.settles += 1
    return super.beginStepSettle()
  }
}

const LONG = 'x'.repeat(4_000)
const HOLD: ReliefChoice = { kind: EReliefDecision.Hold }
const ROTATE: ReliefChoice = { kind: EReliefDecision.Rotate, trigger: EReliefTrigger.Auto }
const NUDGE: ReliefChoice = {
  kind: EReliefDecision.Nudge,
  contextTokens: 90,
  thresholdTokens: 80,
  text: 'rotate soon',
}

const turnWith = async (args: { choice: ReliefChoice; outcome: EReliefOutcome }) => {
  const model = new MeasuredModel([
    { text: 'looking at it', call: 'probe', inputTokens: 90, outputTokens: 5 },
    { text: 'the answer', inputTokens: 5, outputTokens: 1 },
  ])
  const decided: (number | null)[] = []
  const relieved: ReliefChoice[] = []
  const cursors: { record: InMemoryAgentRecord | undefined; relieved: boolean } = {
    record: undefined,
    relieved: false,
  }
  const relief: ContextRelief = {
    decide: ({ projected, window }) => {
      decided.push(projected)
      if (cursors.relieved || projected === null) return HOLD
      return projected >= window * 0.85 ? args.choice : HOLD
    },
    relieve: async ({ threadId, choice }) => {
      relieved.push(choice)
      cursors.relieved = true
      if (args.outcome === EReliefOutcome.Rotated)
        await cursors.record?.append({
          threadId,
          runId: toRunId('relief-run'),
          drafts: [{ type: 'rotated', handoff: 'the brief of the work' }],
        })
      if (args.outcome === EReliefOutcome.Nudged)
        await cursors.record?.append({
          threadId,
          runId: toRunId('relief-run'),
          drafts: [
            { type: 'nudge', text: 'rotate soon', lifetimeSteps: 10_000, contextTokens: 90 },
          ],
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
  const pause = new CountingPause()
  const outcome = await rig.runner.say({ threadId: THREAD, text: LONG, pause })
  return { outcome, model, decided, relieved, settles: pause.settles }
}

const secondRequest = (model: MeasuredModel): string =>
  JSON.stringify(model.requests[1]?.assembled ?? {})

describe('the pre-step relief', () => {
  it('rotates once between two steps and carries the brief into the next step', async () => {
    const { outcome, model, relieved, settles } = await turnWith({
      choice: ROTATE,
      outcome: EReliefOutcome.Rotated,
    })

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(relieved).toEqual([ROTATE])
    expect(model.requests).toHaveLength(2)
    expect(secondRequest(model)).toContain('the brief of the work')
    expect(secondRequest(model)).not.toContain(LONG)
    expect(settles).toBe(model.requests.length + 1)
  })

  it('proceeds with the assembled step when the relief holds', async () => {
    const { outcome, model, relieved } = await turnWith({
      choice: ROTATE,
      outcome: EReliefOutcome.Held,
    })

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(relieved).toHaveLength(1)
    expect(model.requests).toHaveLength(2)
    expect(secondRequest(model)).toContain(LONG)
  })

  it('re-assembles once after a nudge and then runs the step with the nudge in it', async () => {
    const { outcome, model, decided, relieved } = await turnWith({
      choice: NUDGE,
      outcome: EReliefOutcome.Nudged,
    })

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(relieved).toEqual([NUDGE])
    expect(decided).toHaveLength(3)
    expect(model.requests).toHaveLength(2)
    expect(secondRequest(model)).toContain('rotate soon')
    expect(secondRequest(model)).toContain(LONG)
  })

  it('asks with no reading before the first step instead of skipping the decision', async () => {
    const { decided } = await turnWith({ choice: HOLD, outcome: EReliefOutcome.Rotated })

    expect(decided[0]).toBeNull()
  })

  it('never relieves nor settles a step for a hold', async () => {
    const { outcome, model, relieved, settles } = await turnWith({
      choice: HOLD,
      outcome: EReliefOutcome.Rotated,
    })

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(relieved).toEqual([])
    expect(model.requests).toHaveLength(2)
    expect(settles).toBe(model.requests.length)
  })
})
