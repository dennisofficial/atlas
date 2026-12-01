import { describe, expect, it } from 'bun:test'

import { repairActionSpecsOf, repairCardActionsOf } from '@dltech/atlas-client/settings'
import type { RunFailureView } from '@dltech/atlas-client/transcript'
import { ERepairAction, ERunRemedy } from '@dltech/atlas-core'

import { failureCardOf, repairCardOf } from '../run-failure-card-model'

const calls: string[] = []
const remedyHandlers = {
  retry: () => calls.push('retry'),
  fixCredential: () => calls.push('fix'),
  switchModel: () => calls.push('switch'),
  openAgent: (id: string) => calls.push(`agent:${id}`),
  compact: () => calls.push('compact'),
}

const view: RunFailureView = {
  title: 'The run failed',
  detail: 'no credits',
  meta: 'work, claude-opus-5-5',
  actions: [
    { id: ERunRemedy.FixCredential, label: 'Update key', primary: true, disabled: false },
    { id: ERunRemedy.Retry, label: 'Retry', primary: false, disabled: true },
    { id: ERunRemedy.OpenAgent, label: 'View agent', primary: false, disabled: false },
    { id: ERunRemedy.Compact, label: 'Compact', primary: false, disabled: false },
    { id: ERunRemedy.SwitchModel, label: 'Switch model', primary: false, disabled: false },
  ],
}

describe('failureCardOf', () => {
  it('keeps the copy and the action order of the shared view', () => {
    const card = failureCardOf({ view, agentId: 'agt_1', handlers: remedyHandlers })

    expect(card.title).toBe('The run failed')
    expect(card.meta).toBe('work, claude-opus-5-5')
    expect(card.actions.map((a) => [a.label, a.primary, a.disabled])).toEqual([
      ['Update key', true, false],
      ['Retry', false, true],
      ['View agent', false, false],
      ['Compact', false, false],
      ['Switch model', false, false],
    ])
  })

  it('presses the handler of each remedy', () => {
    const card = failureCardOf({ view, agentId: 'agt_1', handlers: remedyHandlers })
    calls.length = 0
    for (const action of card.actions) action.onPress()

    expect(calls).toEqual(['fix', 'retry', 'agent:agt_1', 'compact', 'switch'])
  })

  it('shows the pending label and ignores presses while a retry is pending', () => {
    const card = failureCardOf({
      view: {
        ...view,
        actions: [
          {
            id: ERunRemedy.Retry,
            label: 'Retry',
            primary: true,
            disabled: true,
            pending: true,
            pendingLabel: 'Retrying…',
          },
        ],
      },
      agentId: undefined,
      handlers: remedyHandlers,
    })
    calls.length = 0
    card.actions[0]?.onPress()

    expect(card.actions[0]).toMatchObject({ label: 'Retrying…', pending: true })
    expect(calls).toEqual([])
  })
})

describe('repairCardOf', () => {
  const specs = repairActionSpecsOf({
    actions: [ERepairAction.ReSignIn, ERepairAction.SwapModel],
    otherAccounts: [],
  })
  const selected: string[] = []
  const handlers = {
    retry: () => selected.push('retry'),
    providers: () => selected.push('providers'),
    select: (spec: { action: ERepairAction }) => selected.push(spec.action),
  }
  const repairView = { title: 'Atlas could not call x', detail: 'Anthropic', notes: ['note'] }

  it('maps the shared repair actions to presses', () => {
    const card = repairCardOf({
      view: repairView,
      actions: repairCardActionsOf({ specs, accountKnown: true }),
      busy: false,
      handlers,
    })
    selected.length = 0
    for (const action of card.actions) action.onPress()

    expect(card.notes).toEqual(['note'])
    expect(card.actions.map((a) => [a.label, a.primary])).toEqual([
      ['Re-sign in', true],
      ['Switch model', false],
      ['Retry', false],
    ])
    expect(selected).toEqual([ERepairAction.ReSignIn, ERepairAction.SwapModel, 'retry'])
  })

  it('disables every action while a repair is busy', () => {
    const card = repairCardOf({
      view: repairView,
      actions: repairCardActionsOf({ specs: [], accountKnown: false }),
      busy: true,
      handlers,
    })

    expect(card.actions.map((a) => [a.label, a.disabled])).toEqual([
      ['Retry', true],
      ['Update key', true],
    ])
  })

  it('opens the providers settings from the update key action', () => {
    const card = repairCardOf({
      view: repairView,
      actions: repairCardActionsOf({ specs: [], accountKnown: false }),
      busy: false,
      handlers,
    })
    selected.length = 0
    card.actions[1]?.onPress()

    expect(selected).toEqual(['providers'])
  })
})
