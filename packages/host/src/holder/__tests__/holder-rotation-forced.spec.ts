import { describe, expect, it } from 'bun:test'

import { ScriptedModel } from '@dltech/atlas-agent/testing'
import {
  EContextThreadKind,
  ROTATE_CONTEXT_TOOL_NAME,
  toCallId,
  type EventDraft,
} from '@dltech/atlas-core'

import { rotationOver } from './rotation-rig'

const THRESHOLDS = { nudgeAtTokens: 300_000, rotateAtTokens: 500_000 }
const RUNNING = [{ agentId: 'agent-1', agentType: 'explore', intent: 'find the callers' }]
const RUNNING_LINE =
  'Sub-agents still running: agent-1 (explore): find the callers. Their reports reach you after this rotation; wait for them instead of redoing their work.'

const mainOver = (args: {
  sessionKind: EContextThreadKind
  atPercent?: number | undefined
  pending?: { auto: { percent: number } } | undefined
  drafts?: readonly EventDraft[] | undefined
  used?: number | undefined
  model?: ScriptedModel | undefined
}) =>
  rotationOver({
    used: args.used ?? 600_000,
    atPercent: args.atPercent ?? 0,
    window: 1_000_000,
    model: args.model ?? new ScriptedModel([{ text: 'the brief' }]),
    settings: { sessionKind: args.sessionKind, teammate: THRESHOLDS },
    runningAgents: () => RUNNING,
    pending: args.pending,
    drafts: args.drafts,
  })

describe('HeldRotation at turn end: a refused rotation', () => {
  it('appends no notice, so the refusal never wakes the agent', async () => {
    const { rotation, appended } = mainOver({
      sessionKind: EContextThreadKind.Teammate,
      model: new ScriptedModel([{ throws: new Error('overloaded') }]),
    })

    await rotation.maybeAutoRotate()

    expect(appended).toEqual([])
  })
})

describe('HeldRotation at turn end: a teammate main thread', () => {
  it('rotates past the token threshold while a sub-agent runs, with no pending rotation', async () => {
    const { rotation, appended } = mainOver({ sessionKind: EContextThreadKind.Teammate })

    await rotation.maybeAutoRotate()

    expect(appended).toEqual([
      { type: 'rotated', handoff: 'the brief', instructions: RUNNING_LINE, auto: { percent: 60 } },
    ])
  })

  it('rotates over a live pending rotation, which the rotation consumes', async () => {
    const { rotation, appended } = mainOver({
      sessionKind: EContextThreadKind.Teammate,
      pending: { auto: { percent: 90 } },
    })

    await rotation.maybeAutoRotate()

    expect(appended).toEqual([
      { type: 'rotated', handoff: 'the brief', instructions: RUNNING_LINE, auto: { percent: 60 } },
    ])
    expect(await rotation.hasPending()).toBe(false)
  })
})

describe('HeldRotation at turn end: a top-level main thread', () => {
  it('keeps the percent gate: a pending rotation while a sub-agent runs', async () => {
    const { rotation, appended } = mainOver({
      sessionKind: EContextThreadKind.TopLevel,
      atPercent: 50,
    })

    await rotation.maybeAutoRotate()

    expect(appended).toEqual([{ type: 'rotation-pending', agents: RUNNING, auto: { percent: 60 } }])
  })

  it('does nothing below the percent, whatever the token count', async () => {
    const { rotation, appended } = mainOver({ sessionKind: EContextThreadKind.TopLevel })

    await rotation.maybeAutoRotate()

    expect(appended).toEqual([])
  })

  it('rotates on a self request while a sub-agent runs', async () => {
    const { rotation, appended } = mainOver({
      sessionKind: EContextThreadKind.TopLevel,
      used: 100,
      drafts: [
        {
          type: 'tool-called',
          callId: toCallId('call-rotate'),
          name: ROTATE_CONTEXT_TOOL_NAME,
          input: { instructions: 'keep the plan' },
          ordinal: 0,
        },
        {
          type: 'tool-result',
          callId: toCallId('call-rotate'),
          name: ROTATE_CONTEXT_TOOL_NAME,
          output: 'ok',
        },
      ],
    })

    await rotation.maybeAutoRotate()

    expect(appended).toEqual([
      { type: 'rotated', handoff: 'the brief', instructions: `keep the plan\n\n${RUNNING_LINE}` },
    ])
  })
})
