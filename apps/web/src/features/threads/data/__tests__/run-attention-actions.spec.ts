import { describe, expect, it } from 'bun:test'

import type { RunFailureAction } from '@dltech/atlas-client/transcript'
import { ERunRemedy } from '@dltech/atlas-core'

import { runAttentionActionsOf, type RunRemedyHandlers } from '../run-attention-actions'

const calls: string[] = []
const handlers: RunRemedyHandlers = {
  retry: () => calls.push('retry'),
  resume: () => calls.push('resume'),
  fixCredential: () => calls.push('fix'),
  switchModel: () => calls.push('switch'),
  openAgent: (id) => calls.push(`agent:${id}`),
  compact: () => calls.push('compact'),
}

const action = (id: ERunRemedy, over: Partial<RunFailureAction> = {}): RunFailureAction => ({
  id,
  label: id,
  primary: false,
  disabled: false,
  ...over,
})

describe('runAttentionActionsOf', () => {
  it('binds each action to the handler of its remedy', () => {
    const actions = runAttentionActionsOf({
      actions: [
        action(ERunRemedy.FixCredential),
        action(ERunRemedy.Retry),
        action(ERunRemedy.SwitchModel),
        action(ERunRemedy.OpenAgent),
      ],
      agentId: 'agt_1',
      handlers,
    })
    calls.length = 0
    for (const bound of actions) bound.onSelect()

    expect(calls).toEqual(['fix', 'retry', 'switch', 'agent:agt_1'])
  })

  it('keeps a pending action as a no-op click', () => {
    const actions = runAttentionActionsOf({
      actions: [action(ERunRemedy.Retry, { pending: true, pendingLabel: 'Retrying…' })],
      agentId: undefined,
      handlers,
    })
    calls.length = 0
    actions[0]?.onSelect()

    expect(calls).toEqual([])
    expect(actions[0]?.pendingLabel).toBe('Retrying…')
  })
})
