import { describe, expect, it } from 'bun:test'

import { ScriptedModel } from '@dltech/atlas-agent/testing'
import {
  EContextThreadKind,
  EReliefDecision,
  EReliefTrigger,
  ROTATE_CONTEXT_TOOL_NAME,
  toCallId,
  type EventDraft,
  type ReliefChoice,
} from '@dltech/atlas-core'
import { ESpan, ESpanOutcome } from '@dltech/atlas-observability'
import { RecordingTracer } from '@dltech/atlas-observability/testing'

import type { HeldRotation } from '../rotation'
import { rotationOver, THREAD_ID } from './rotation-rig'

const THRESHOLDS = { nudgeAtTokens: 300_000, rotateAtTokens: 500_000 }
const WINDOW = 1_000_000
const MEASURED: EventDraft = {
  type: 'assistant-said',
  parts: [{ type: 'text', text: 'measured' }],
  usage: { inputTokens: 600_000, outputTokens: 0, requestChars: 2_400_000 },
}

const subAgentOver = (args: { tracer: RecordingTracer; drafts?: readonly EventDraft[] }) =>
  rotationOver({
    used: 0,
    atPercent: 0,
    window: WINDOW,
    model: new ScriptedModel([{ text: 'the brief' }]),
    settings: { subAgent: THRESHOLDS },
    threadKind: EContextThreadKind.SubAgent,
    trace: args.tracer,
    drafts: [MEASURED, ...(args.drafts ?? [])],
  })

const relieveInTurn = (args: {
  tracer: RecordingTracer
  rotation: HeldRotation
  choice: ReliefChoice
  projected: number | null
}) =>
  args.tracer.span({
    name: ESpan.Turn,
    root: true,
    run: () =>
      args.rotation.contextRelief().relieve({
        threadId: THREAD_ID,
        choice: args.choice,
        projected: args.projected,
        window: WINDOW,
        sizes: { total: 2_400_000, messages: 2_000_000 },
        signal: new AbortController().signal,
      }),
  })

describe('the rotation spans', () => {
  it('records a forced rotation under the turn with the context before and after', async () => {
    const tracer = new RecordingTracer()
    const { rotation } = subAgentOver({ tracer })

    await relieveInTurn({
      tracer,
      rotation,
      choice: { kind: EReliefDecision.Rotate, trigger: EReliefTrigger.Forced },
      projected: 600_000,
    })

    const [span] = tracer.named(ESpan.ContextRotation)
    expect(span?.parent?.name).toBe(ESpan.Turn)
    expect(span?.fields).toEqual({
      threadId: THREAD_ID,
      provider: 'scripted',
      model: 'scripted-1',
      reason: 'forced',
      status: 'rotated',
      outcome: ESpanOutcome.Ok,
      extra: {
        threadKind: EContextThreadKind.SubAgent,
        contextTokensBefore: 600_000,
        contextTokensAfter: 100_003,
        windowTokens: WINDOW,
        thresholdTokens: 500_000,
        afterNudge: false,
        runningAgents: 0,
        instructed: false,
      },
    })
  })

  it('records a nudge with its thresholds', async () => {
    const tracer = new RecordingTracer()
    const { rotation } = subAgentOver({ tracer })

    await relieveInTurn({
      tracer,
      rotation,
      choice: {
        kind: EReliefDecision.Nudge,
        contextTokens: 350_000,
        thresholdTokens: 300_000,
        text: 'rotate soon',
      },
      projected: 350_000,
    })

    const [span] = tracer.named(ESpan.ContextNudge)
    expect(span?.parent?.name).toBe(ESpan.Turn)
    expect(span?.fields).toMatchObject({
      threadId: THREAD_ID,
      provider: 'scripted',
      model: 'scripted-1',
      outcome: ESpanOutcome.Ok,
      extra: {
        threadKind: EContextThreadKind.SubAgent,
        contextTokens: 350_000,
        thresholdTokens: 300_000,
        rotateAtTokens: 500_000,
        windowTokens: WINDOW,
      },
    })
  })

  it('marks a self rotation after a nudge, and keeps the instructions off the span', async () => {
    const tracer = new RecordingTracer()
    const { rotation } = subAgentOver({
      tracer,
      drafts: [
        { type: 'nudge', text: 'rotate soon', lifetimeSteps: 10_000, contextTokens: 350_000 },
        {
          type: 'tool-called',
          callId: toCallId('call-rotate'),
          name: ROTATE_CONTEXT_TOOL_NAME,
          input: { instructions: 'keep the plan' },
          ordinal: 0,
        },
      ],
    })

    await relieveInTurn({
      tracer,
      rotation,
      choice: {
        kind: EReliefDecision.Rotate,
        trigger: EReliefTrigger.Self,
        callId: toCallId('call-rotate'),
        instructions: 'keep the plan',
      },
      projected: 360_000,
    })

    const [span] = tracer.named(ESpan.ContextRotation)
    expect(span?.fields.reason).toBe('self')
    expect(span?.fields.extra).toMatchObject({ afterNudge: true, instructed: true })
    expect(JSON.stringify(span?.fields)).not.toContain('keep the plan')
  })

  it('opens a root span for a turn-end rotation and a pending one', async () => {
    const tracer = new RecordingTracer()
    const running = [{ agentId: 'agent-1', agentType: 'explore' }]
    const teammate = rotationOver({
      used: 600_000,
      atPercent: 0,
      window: WINDOW,
      model: new ScriptedModel([{ text: 'the brief' }]),
      settings: { sessionKind: EContextThreadKind.Teammate, teammate: THRESHOLDS },
      runningAgents: () => running,
      trace: tracer,
    })
    const topLevel = rotationOver({
      used: 600_000,
      atPercent: 50,
      window: WINDOW,
      model: new ScriptedModel([]),
      runningAgents: () => running,
      trace: tracer,
    })

    await teammate.rotation.maybeAutoRotate()
    await topLevel.rotation.maybeAutoRotate()

    const [forced, pending] = tracer.named(ESpan.ContextRotation)
    expect(forced?.parent).toBeUndefined()
    expect(forced?.fields).toMatchObject({
      reason: 'forced',
      status: 'rotated',
      extra: { threadKind: EContextThreadKind.Teammate, runningAgents: 1, instructed: true },
    })
    expect(pending?.parent).toBeUndefined()
    expect(pending?.fields).toMatchObject({
      reason: 'auto',
      status: 'pending',
      extra: { threadKind: EContextThreadKind.TopLevel, atPercent: 50 },
    })
  })
})
