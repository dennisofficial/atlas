import { describe, expect, it } from 'bun:test'

import { EReliefOutcome } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import {
  CONTEXT_NUDGE_LIFETIME_STEPS,
  EContextThreadKind,
  EFinishReason,
  EReliefDecision,
  EReliefTrigger,
  ROTATE_CONTEXT_TOOL_NAME,
  ROTATION_REFUSED_NOTICE_STEPS,
  rotationRefusedText,
  subAgentNudgeText,
  toCallId,
  type Event,
  type EventDraft,
  type RecordEvent,
  type ReliefChoice,
} from '@dltech/atlas-core'

import type { HeldRotation } from '../rotation'
import { rotationOver, THREAD_ID } from './rotation-rig'

const SIZES = { total: 2_400_000, messages: 2_000_000 }
const THRESHOLDS = { nudgeAtTokens: 300_000, rotateAtTokens: 500_000 }
const RUNNING = [{ agentId: 'agent-1', agentType: 'explore', intent: 'find the callers' }]
const RUNNING_LINE =
  'Sub-agents still running: agent-1 (explore): find the callers. Their reports reach you after this rotation; wait for them instead of redoing their work.'

const decideWith = (args: {
  rotation: HeldRotation
  events: readonly RecordEvent[]
  projected: number | null
  window: number
}): ReliefChoice =>
  args.rotation.contextRelief().decide({
    events: args.events as readonly Event[],
    projected: args.projected,
    window: args.window,
  })

const relieveWith = (args: {
  rotation: HeldRotation
  choice: ReliefChoice
  projected: number | null
  window: number
}): Promise<EReliefOutcome> =>
  args.rotation.contextRelief().relieve({
    threadId: THREAD_ID,
    choice: args.choice,
    projected: args.projected,
    window: args.window,
    sizes: SIZES,
    signal: new AbortController().signal,
  })

const requestDrafts = (instructions: string): EventDraft[] => [
  {
    type: 'tool-called',
    callId: toCallId('call-rotate'),
    name: ROTATE_CONTEXT_TOOL_NAME,
    input: { instructions },
    ordinal: 0,
  },
  {
    type: 'tool-result',
    callId: toCallId('call-rotate'),
    name: ROTATE_CONTEXT_TOOL_NAME,
    output: 'ok',
  },
]

const subAgentOver = (args: { model: ScriptedModel; used?: number | undefined }) =>
  rotationOver({
    used: args.used ?? 0,
    atPercent: 0,
    window: 1_000_000,
    model: args.model,
    settings: { subAgent: THRESHOLDS },
    threadKind: EContextThreadKind.SubAgent,
  })

describe('HeldRotation contextRelief: the percent', () => {
  it('decides an auto rotation once the projected request reaches the percent', () => {
    const { rotation, events } = rotationOver({
      used: 0,
      atPercent: 70,
      model: new ScriptedModel([]),
    })

    expect(decideWith({ rotation, events, projected: 880, window: 1_000 })).toEqual({
      kind: EReliefDecision.Rotate,
      trigger: EReliefTrigger.Auto,
    })
    expect(decideWith({ rotation, events, projected: 600, window: 1_000 }).kind).toBe(
      EReliefDecision.Hold,
    )
  })

  it('reads a window of zero as unknown, so the percent holds', () => {
    const { rotation, events } = rotationOver({
      used: 0,
      atPercent: 50,
      model: new ScriptedModel([]),
    })

    expect(decideWith({ rotation, events, projected: 880, window: 0 }).kind).toBe(
      EReliefDecision.Hold,
    )
  })

  it('rotates an auto choice with the percent of the projected request', async () => {
    const { rotation, appended } = rotationOver({
      used: 900,
      atPercent: 50,
      model: new ScriptedModel([{ text: 'the brief' }]),
    })

    const outcome = await relieveWith({
      rotation,
      choice: { kind: EReliefDecision.Rotate, trigger: EReliefTrigger.Auto },
      projected: 880,
      window: 1_000,
    })

    expect(outcome).toBe(EReliefOutcome.Rotated)
    expect(appended).toEqual([{ type: 'rotated', handoff: 'the brief', auto: { percent: 88 } }])
  })

  it('holds an auto choice without a model call while a child runs', async () => {
    const model = new ScriptedModel([{ text: 'the brief' }])
    const { rotation, appended } = rotationOver({
      used: 900,
      atPercent: 50,
      model,
      runningAgents: () => RUNNING,
    })

    const outcome = await relieveWith({
      rotation,
      choice: { kind: EReliefDecision.Rotate, trigger: EReliefTrigger.Auto },
      projected: 880,
      window: 1_000,
    })

    expect(outcome).toBe(EReliefOutcome.Held)
    expect(model.requests).toEqual([])
    expect(appended).toEqual([])
  })
})

describe('HeldRotation contextRelief: a teammate main thread', () => {
  const teammateOver = (args: { model: ScriptedModel; sessionKind: EContextThreadKind }) =>
    rotationOver({
      used: 600_000,
      atPercent: 0,
      window: 1_000_000,
      model: args.model,
      settings: { sessionKind: args.sessionKind, teammate: THRESHOLDS, subAgent: THRESHOLDS },
      runningAgents: () => RUNNING,
    })

  it('rotates mid-turn past the token threshold while a sub-agent runs, and names it', async () => {
    const model = new ScriptedModel([{ text: 'the brief' }])
    const { rotation, events, appended } = teammateOver({
      model,
      sessionKind: EContextThreadKind.Teammate,
    })

    const choice = decideWith({ rotation, events, projected: 600_000, window: 1_000_000 })
    const outcome = await relieveWith({ rotation, choice, projected: 600_000, window: 1_000_000 })

    expect(choice).toEqual({ kind: EReliefDecision.Rotate, trigger: EReliefTrigger.Forced })
    expect(outcome).toBe(EReliefOutcome.Rotated)
    expect(appended).toEqual([
      { type: 'rotated', handoff: 'the brief', instructions: RUNNING_LINE, auto: { percent: 60 } },
    ])
    expect(JSON.stringify(model.requests[0]?.assembled)).toContain('agent-1 (explore)')
  })

  it('keeps a top-level main thread on the percent alone', () => {
    const { rotation, events } = teammateOver({
      model: new ScriptedModel([]),
      sessionKind: EContextThreadKind.TopLevel,
    })

    expect(decideWith({ rotation, events, projected: 600_000, window: 1_000_000 }).kind).toBe(
      EReliefDecision.Hold,
    )
  })
})

describe('HeldRotation contextRelief: the nudge', () => {
  it('nudges, reminds once closer to the limit, and starts over after a rotation', async () => {
    const { rotation, events, appended } = subAgentOver({
      model: new ScriptedModel([{ text: 'the brief' }]),
    })

    const first = decideWith({ rotation, events, projected: 350_000, window: 1_000_000 })
    const nudged = await relieveWith({
      rotation,
      choice: first,
      projected: 350_000,
      window: 1_000_000,
    })
    const again = decideWith({ rotation, events, projected: 360_000, window: 1_000_000 })
    const reminder = decideWith({ rotation, events, projected: 410_000, window: 1_000_000 })
    await relieveWith({ rotation, choice: reminder, projected: 410_000, window: 1_000_000 })
    const reminded = decideWith({ rotation, events, projected: 450_000, window: 1_000_000 })
    const forced = decideWith({ rotation, events, projected: 600_000, window: 1_000_000 })
    await relieveWith({ rotation, choice: forced, projected: 600_000, window: 1_000_000 })
    const fresh = decideWith({ rotation, events, projected: 350_000, window: 1_000_000 })

    expect(nudged).toBe(EReliefOutcome.Nudged)
    expect(appended[0]).toEqual({
      type: 'nudge',
      text: subAgentNudgeText(350_000),
      lifetimeSteps: CONTEXT_NUDGE_LIFETIME_STEPS,
      contextTokens: 350_000,
    })
    expect(again.kind).toBe(EReliefDecision.Hold)
    expect(appended[1]).toEqual({
      type: 'nudge',
      text: expect.stringContaining('At 500k tokens'),
      lifetimeSteps: CONTEXT_NUDGE_LIFETIME_STEPS,
      contextTokens: 410_000,
    })
    expect(reminded.kind).toBe(EReliefDecision.Hold)
    expect(forced).toEqual({ kind: EReliefDecision.Rotate, trigger: EReliefTrigger.Forced })
    expect(fresh.kind).toBe(EReliefDecision.Nudge)
  })
})

describe('HeldRotation contextRelief: a self request', () => {
  it('rotates with the instructions of a settled rotate_context call', async () => {
    const { rotation, events, appended } = rotationOver({
      used: 100,
      atPercent: 0,
      model: new ScriptedModel([{ text: 'the brief' }]),
      drafts: requestDrafts('keep the plan'),
    })

    const choice = decideWith({ rotation, events, projected: null, window: 1_000 })
    const outcome = await relieveWith({ rotation, choice, projected: null, window: 1_000 })

    expect(choice).toEqual({
      kind: EReliefDecision.Rotate,
      trigger: EReliefTrigger.Self,
      callId: toCallId('call-rotate'),
      instructions: 'keep the plan',
    })
    expect(outcome).toBe(EReliefOutcome.Rotated)
    expect(appended).toEqual([
      { type: 'rotated', handoff: 'the brief', instructions: 'keep the plan' },
    ])
  })

  it('does not retry a refused request for the same call', async () => {
    const model = new ScriptedModel([{ throws: new Error('no handoff') }, { text: 'the brief' }])
    const { rotation, events, appended } = rotationOver({
      used: 100,
      atPercent: 0,
      model,
      drafts: requestDrafts('keep the plan'),
    })

    const choice = decideWith({ rotation, events, projected: null, window: 1_000 })
    const outcome = await relieveWith({ rotation, choice, projected: null, window: 1_000 })
    const next = decideWith({ rotation, events, projected: null, window: 1_000 })

    expect(outcome).toBe(EReliefOutcome.Held)
    expect(next.kind).toBe(EReliefDecision.Hold)
    expect(model.requests).toHaveLength(1)
    expect(appended).toEqual([
      {
        type: 'nudge',
        text: rotationRefusedText({
          trigger: EReliefTrigger.Self,
          reason: 'The handoff could not be written: no handoff',
        }),
        lifetimeSteps: ROTATION_REFUSED_NOTICE_STEPS,
      },
    ])
  })

  it('rotates when the content filter blocks the brief', async () => {
    const { rotation, events, appended } = rotationOver({
      used: 100,
      atPercent: 0,
      model: new ScriptedModel([{ text: '', finishReason: EFinishReason.ContentFilter }]),
      drafts: requestDrafts('keep the plan'),
    })

    const choice = decideWith({ rotation, events, projected: null, window: 1_000 })
    const outcome = await relieveWith({ rotation, choice, projected: null, window: 1_000 })

    expect(outcome).toBe(EReliefOutcome.Rotated)
    expect(appended[0]).toMatchObject({ type: 'rotated', instructions: 'keep the plan' })
  })
})

describe('HeldRotation contextRelief: a refused forced rotation', () => {
  it('retries only once the context grew past the failed attempt', async () => {
    const model = new ScriptedModel([{ throws: new Error('no handoff') }, { text: 'the brief' }])
    const { rotation, events } = subAgentOver({ model })

    const choice = decideWith({ rotation, events, projected: 600_000, window: 1_000_000 })
    const outcome = await relieveWith({ rotation, choice, projected: 600_000, window: 1_000_000 })

    expect(outcome).toBe(EReliefOutcome.Held)
    expect(decideWith({ rotation, events, projected: 620_000, window: 1_000_000 }).kind).toBe(
      EReliefDecision.Hold,
    )
    expect(decideWith({ rotation, events, projected: 650_000, window: 1_000_000 })).toEqual({
      kind: EReliefDecision.Rotate,
      trigger: EReliefTrigger.Forced,
    })
  })
})
