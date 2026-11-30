import { describe, expect, it } from 'bun:test'

import { chainEvents } from '../chain-events'
import { recordEventSchema, type RecordEventBody } from '../event'
import { preparedInstanceOf, preparedOnOf, reusesPreparedWorkspace } from '../workspace-instance'
import { EWorkspaceStep, EWorkspaceStepState } from '../workspace'
import { NOW, runId, threadId } from './support'

const log = (bodies: RecordEventBody[]) =>
  chainEvents({ threadId, runId, epoch: 1, at: NOW, bodies })

const preparedOn = (instanceId?: string): RecordEventBody =>
  instanceId === undefined
    ? { type: 'workspace-prepared' }
    : { type: 'workspace-prepared', instanceId }

const setup = (state: EWorkspaceStepState): RecordEventBody => ({
  type: 'workspace-step',
  step: EWorkspaceStep.Setup,
  state,
})

describe('workspace-prepared instance', () => {
  it('round-trips the instance id through the record schema', () => {
    const [event] = log([preparedOn('i-1')])
    expect(recordEventSchema.parse(event)).toMatchObject({
      type: 'workspace-prepared',
      instanceId: 'i-1',
    })
  })

  it('reads the instance of the last workspace-prepared', () => {
    expect(preparedInstanceOf(log([preparedOn('i-1'), preparedOn('i-2')]))).toBe('i-2')
    expect(preparedInstanceOf(log([preparedOn()]))).toBeUndefined()
    expect(preparedInstanceOf(log([]))).toBeUndefined()
  })

  it('has no prepared instance before any workspace-prepared', () => {
    expect(preparedOnOf(log([{ type: 'user-said', text: 'hi' }]))).toBeUndefined()
  })

  it('has no prepared instance while a setup script is still running', () => {
    const events = log([preparedOn('i-1'), setup(EWorkspaceStepState.Started)])
    expect(preparedOnOf(events)).toBeUndefined()
  })

  it('has the instance once the setup script ended', () => {
    const events = log([
      preparedOn('i-1'),
      setup(EWorkspaceStepState.Started),
      setup(EWorkspaceStepState.Done),
    ])
    expect(preparedOnOf(events)).toEqual({ instanceId: 'i-1' })
  })
})

describe('reusesPreparedWorkspace', () => {
  it('reuses when the recorded instance is the current one', () => {
    expect(reusesPreparedWorkspace({ preparedOn: { instanceId: 'i-1' }, instanceId: 'i-1' })).toBe(
      true,
    )
  })

  it('sets up again on another instance', () => {
    expect(reusesPreparedWorkspace({ preparedOn: { instanceId: 'i-1' }, instanceId: 'i-2' })).toBe(
      false,
    )
  })

  it('sets up again when the current instance is unknown but one was recorded', () => {
    expect(
      reusesPreparedWorkspace({ preparedOn: { instanceId: 'i-1' }, instanceId: undefined }),
    ).toBe(false)
  })

  it('reuses a workspace prepared before instances were recorded', () => {
    expect(
      reusesPreparedWorkspace({ preparedOn: { instanceId: undefined }, instanceId: 'i-9' }),
    ).toBe(true)
  })

  it('sets up a workspace that was never prepared', () => {
    expect(reusesPreparedWorkspace({ preparedOn: undefined, instanceId: 'i-1' })).toBe(false)
  })
})
