import { describe, expect, it } from 'bun:test'

import { ERunRemedy } from '@dltech/atlas-core'

import type { RunAttention } from '../run-attention'
import { runFailureActionsOf } from '../run-failure-actions'

const attentionOf = (remedies: [ERunRemedy, boolean][]): RunAttention => ({
  failure: null,
  message: '',
  failureSeq: 3,
  runId: null,
  remedies: remedies.map(([remedy, enabled]) => ({ remedy, enabled })),
  dismissible: true,
  busyReason: null,
})

const actionsOf = (remedies: [ERunRemedy, boolean][], agentId?: string) =>
  runFailureActionsOf({ attention: attentionOf(remedies), agentId })

describe('runFailureActionsOf', () => {
  it('labels auth remedies in order with the first primary', () => {
    const actions = actionsOf([
      [ERunRemedy.FixCredential, true],
      [ERunRemedy.Retry, true],
      [ERunRemedy.SwitchModel, true],
    ])

    expect(actions.map((a) => [a.id, a.label, a.primary, a.disabled])).toEqual([
      [ERunRemedy.FixCredential, 'Update key', true, false],
      [ERunRemedy.Retry, 'Retry', false, false],
      [ERunRemedy.SwitchModel, 'Switch model', false, false],
    ])
  })

  it('disables the remedies the attention says are not enabled', () => {
    const actions = actionsOf([
      [ERunRemedy.Retry, false],
      [ERunRemedy.SwitchModel, true],
    ])

    expect(actions.map((a) => a.disabled)).toEqual([true, false])
  })

  it('offers resume and a switch model fallback for an interrupted run', () => {
    expect(actionsOf([[ERunRemedy.Resume, true]]).map((a) => [a.label, a.primary])).toEqual([
      ['Resume', true],
      ['Switch model', false],
    ])
  })

  it('makes the fallback switch model primary when there is no other remedy', () => {
    expect(actionsOf([]).map((a) => [a.label, a.primary])).toEqual([['Switch model', true]])
  })

  it('does not repeat switch model when the failure already offers it', () => {
    const labels = actionsOf([
      [ERunRemedy.Retry, true],
      [ERunRemedy.SwitchModel, true],
    ]).map((a) => a.label)

    expect(labels).toEqual(['Retry', 'Switch model'])
  })

  it('offers the agent remedy only with an agent id', () => {
    const remedies: [ERunRemedy, boolean][] = [
      [ERunRemedy.OpenAgent, true],
      [ERunRemedy.Retry, true],
    ]

    expect(actionsOf(remedies).map((a) => a.label)).toEqual(['Retry', 'Switch model'])
    expect(actionsOf(remedies, 'agt_1').map((a) => a.label)).toEqual([
      'View agent',
      'Retry',
      'Switch model',
    ])
  })

  it('offers compact before switch model for a context overflow', () => {
    const labels = actionsOf([
      [ERunRemedy.Compact, true],
      [ERunRemedy.SwitchModel, true],
    ]).map((a) => a.label)

    expect(labels).toEqual(['Compact', 'Switch model'])
  })

  it('renders a pending retry as disabled with the pending label', () => {
    const actions = runFailureActionsOf({
      attention: attentionOf([[ERunRemedy.Retry, true]]),
      agentId: undefined,
      pending: ERunRemedy.Retry,
    })

    expect(actions.map((a) => [a.pending, a.pendingLabel, a.disabled])).toEqual([
      [true, 'Retrying…', true],
      [undefined, undefined, false],
    ])
  })

  it('renders a pending resume with its own label and leaves other actions alone', () => {
    const actions = runFailureActionsOf({
      attention: attentionOf([
        [ERunRemedy.Resume, true],
        [ERunRemedy.SwitchModel, true],
      ]),
      agentId: undefined,
      pending: ERunRemedy.Resume,
    })

    expect(actions.map((a) => [a.pendingLabel, a.disabled])).toEqual([
      ['Resuming…', true],
      [undefined, false],
    ])
  })
})
