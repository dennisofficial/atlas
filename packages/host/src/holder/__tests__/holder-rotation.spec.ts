import { describe, expect, it } from 'bun:test'

import { ScriptedModel } from '@dltech/atlas-agent/testing'

import { RecordingLog, rotationOver } from './rotation-rig'

describe('HeldRotation', () => {
  it('appends one rotated at the threshold, with the measured percent', async () => {
    const { rotation, appended } = rotationOver({
      used: 900,
      atPercent: 50,
      model: new ScriptedModel([{ text: 'the brief' }]),
    })

    await rotation.maybeAutoRotate()

    expect(appended).toEqual([{ type: 'rotated', handoff: 'the brief', auto: { percent: 90 } }])
  })

  it('holds below the threshold', async () => {
    const { rotation, appended } = rotationOver({
      used: 900,
      atPercent: 95,
      model: new ScriptedModel([{ text: 'the brief' }]),
    })

    await rotation.maybeAutoRotate()

    expect(appended).toEqual([])
  })

  it('holds when the setting is zero', async () => {
    const { rotation, appended } = rotationOver({
      used: 900,
      atPercent: 0,
      model: new ScriptedModel([{ text: 'the brief' }]),
    })

    await rotation.maybeAutoRotate()

    expect(appended).toEqual([])
  })

  it('records one pending rotation while a child runs, and makes no model call', async () => {
    const model = new ScriptedModel([{ text: 'the brief' }])
    const agents = [{ agentId: 'agent-1', agentType: 'explore', intent: 'find the callers' }]
    const { rotation, appended } = rotationOver({
      used: 900,
      atPercent: 50,
      model,
      runningAgents: () => agents,
    })

    await rotation.maybeAutoRotate()

    expect(model.requests).toEqual([])
    expect(appended).toEqual([{ type: 'rotation-pending', agents, auto: { percent: 90 } }])
  })

  it('records the pending rotation once, however often the turn ends', async () => {
    const agents = [{ agentId: 'agent-1', agentType: 'explore' }]
    const { rotation, appended } = rotationOver({
      used: 900,
      atPercent: 50,
      model: new ScriptedModel([]),
      runningAgents: () => agents,
    })

    await rotation.maybeAutoRotate()
    await rotation.maybeAutoRotate()

    expect(appended).toHaveLength(1)
  })

  it('rotates the pending once the last sub-agent ends, before the report drains', async () => {
    let agents = [{ agentId: 'agent-1', agentType: 'explore', intent: 'find the callers' }]
    const { rotation, appended } = rotationOver({
      used: 900,
      atPercent: 50,
      model: new ScriptedModel([{ text: 'the brief' }]),
      runningAgents: () => agents,
    })

    await rotation.maybeAutoRotate()
    agents = []
    await rotation.releasePending()

    expect(appended.at(-1)).toEqual({
      type: 'rotated',
      handoff: 'the brief',
      auto: { percent: 90 },
    })
  })

  it('holds the pending rotation while a turn runs', async () => {
    const model = new ScriptedModel([{ text: 'the brief' }])
    const { rotation, appended } = rotationOver({
      used: 900,
      atPercent: 50,
      model,
      turnRunning: true,
      pending: { auto: { percent: 90 } },
    })

    await rotation.releasePending()

    expect(appended).toEqual([])
    expect(model.requests).toEqual([])
  })

  it('keeps the instructions of a manual rotate on the pending rotation', async () => {
    const { rotation, appended } = rotationOver({
      used: 0,
      atPercent: 50,
      model: new ScriptedModel([{ text: 'the brief' }]),
      pending: { instructions: 'ship the migration first' },
    })

    await rotation.releasePending()

    expect(appended).toEqual([
      {
        type: 'rotated',
        handoff: 'the brief',
        instructions: 'ship the migration first',
      },
    ])
  })

  it('appends nothing and logs the refusal when the handoff fails', async () => {
    const log = new RecordingLog()
    const { rotation, appended } = rotationOver({
      used: 900,
      atPercent: 50,
      model: new ScriptedModel([{ throws: new Error('no handoff') }]),
      log,
    })

    await rotation.maybeAutoRotate()

    expect(appended).toEqual([])
    expect(log.warnings().some((line) => line.includes('The handoff could not be written'))).toBe(
      true,
    )
  })

  it('stops holding and stops waiting once one attempt at the pending rotation fails', async () => {
    const model = new ScriptedModel([{ throws: new Error('no handoff') }])
    let agents = [{ agentId: 'agent-1', agentType: 'explore', intent: 'find the callers' }]
    const { rotation, appended } = rotationOver({
      used: 900,
      atPercent: 50,
      model,
      runningAgents: () => agents,
      pending: { auto: { percent: 90 } },
    })

    agents = []
    const held = await rotation.holdBeforeIntake({ delivering: ['agent-1'] })
    await rotation.releasePending()
    await rotation.releasePending()

    expect([...held]).toEqual([])
    expect(await rotation.hasPending()).toBe(false)
    expect(model.requests).toHaveLength(1)
    expect(appended).toEqual([])
  })

  it('queues the turn-end check behind a lap release instead of dropping it', async () => {
    const agents = [{ agentId: 'agent-1', agentType: 'explore' }]
    const { rotation, appended } = rotationOver({
      used: 950,
      atPercent: 85,
      model: new ScriptedModel([{ text: 'the brief' }]),
      runningAgents: () => agents,
    })

    await Promise.all([rotation.releasePending(), rotation.maybeAutoRotate()])

    expect(appended).toEqual([{ type: 'rotation-pending', agents, auto: { percent: 95 } }])
  })
})

describe('HeldRotation before an inbox pass', () => {
  it('runs the pending rotation first when no sub-agent runs, and holds nothing', async () => {
    const { rotation, appended } = rotationOver({
      used: 900,
      atPercent: 50,
      model: new ScriptedModel([{ text: 'the brief' }]),
      pending: { auto: { percent: 90 } },
    })

    const held = await rotation.holdBeforeIntake({ delivering: ['agent-1'] })

    expect([...held]).toEqual([])
    expect(appended).toEqual([{ type: 'rotated', handoff: 'the brief', auto: { percent: 90 } }])
  })

  it('keeps the last sub-agent output queued while a turn runs', async () => {
    const model = new ScriptedModel([{ text: 'the brief' }])
    const { rotation, appended } = rotationOver({
      used: 900,
      atPercent: 50,
      model,
      turnRunning: true,
      pending: { auto: { percent: 90 } },
    })

    const held = await rotation.holdBeforeIntake({ delivering: ['agent-1', 'agent-2'] })

    expect([...held]).toEqual(['agent-1', 'agent-2'])
    expect(appended).toEqual([])
    expect(model.requests).toEqual([])
  })

  it('keeps the last running sub-agent queued and leaves the others alone', async () => {
    const { rotation } = rotationOver({
      used: 900,
      atPercent: 50,
      model: new ScriptedModel([{ text: 'the brief' }]),
      runningAgents: () => [{ agentId: 'agent-2', agentType: 'explore' }],
      pending: { auto: { percent: 90 } },
    })

    const held = await rotation.holdBeforeIntake({ delivering: ['agent-1', 'agent-2'] })

    expect([...held]).toEqual(['agent-2'])
  })

  it('holds nothing and keeps the rotation while two sub-agents still run', async () => {
    const { rotation, appended } = rotationOver({
      used: 900,
      atPercent: 50,
      model: new ScriptedModel([{ text: 'the brief' }]),
      runningAgents: () => [
        { agentId: 'agent-1', agentType: 'explore' },
        { agentId: 'agent-2', agentType: 'explore' },
      ],
      pending: { auto: { percent: 90 } },
    })

    const held = await rotation.holdBeforeIntake({ delivering: ['agent-1'] })

    expect([...held]).toEqual([])
    expect(appended).toEqual([])
  })

  it('does nothing when no rotation waits', async () => {
    const { rotation, appended } = rotationOver({
      used: 900,
      atPercent: 50,
      model: new ScriptedModel([{ text: 'the brief' }]),
    })

    const held = await rotation.holdBeforeIntake({ delivering: ['agent-1'] })

    expect([...held]).toEqual([])
    expect(appended).toEqual([])
  })
})
