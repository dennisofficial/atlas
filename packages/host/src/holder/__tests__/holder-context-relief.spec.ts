import { describe, expect, it } from 'bun:test'

import { EReliefOutcome } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'

import { rotationOver, THREAD_ID } from './rotation-rig'

describe('HeldRotation contextRelief', () => {
  it('reports the configured percent', () => {
    const { rotation } = rotationOver({
      used: 900,
      atPercent: 70,
      model: new ScriptedModel([]),
    })

    expect(rotation.contextRelief().atPercent()).toBe(70)
  })

  it('rotates with the percent it is given and reports a rotation', async () => {
    const { rotation, appended } = rotationOver({
      used: 900,
      atPercent: 50,
      model: new ScriptedModel([{ text: 'the brief' }]),
    })

    const outcome = await rotation.contextRelief().relieve({
      threadId: THREAD_ID,
      percent: 88,
      signal: new AbortController().signal,
    })

    expect(outcome).toBe(EReliefOutcome.Rotated)
    expect(appended).toEqual([{ type: 'rotated', handoff: 'the brief', auto: { percent: 88 } }])
  })

  it('holds without a model call while a child runs', async () => {
    const model = new ScriptedModel([{ text: 'the brief' }])
    const { rotation, appended } = rotationOver({
      used: 900,
      atPercent: 50,
      model,
      runningAgents: () => [{ agentId: 'agent-1', agentType: 'explore' }],
    })

    const outcome = await rotation.contextRelief().relieve({
      threadId: THREAD_ID,
      percent: 88,
      signal: new AbortController().signal,
    })

    expect(outcome).toBe(EReliefOutcome.Held)
    expect(model.requests).toEqual([])
    expect(appended).toEqual([])
  })
})
