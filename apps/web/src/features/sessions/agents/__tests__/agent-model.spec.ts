import { describe, expect, it } from 'bun:test'

import { EEffort as ECoreEffort } from '@dltech/atlas-core'
import { agentModelSetArgs } from '@dltech/atlas-plugin-crew/core'
import { EEffort } from '@dltech/atlas-ui/ai/model-selector'

import { agentModelCommandOf, agentPickOf, recordedMatches } from '../agent-model'

const RECORDED = {
  ref: 'anthropic/claude-sonnet-5',
  label: 'Sonnet 5',
  effort: ECoreEffort.High,
  fast: false,
}
const CHOSEN = { id: 'openai/gpt-5', effort: EEffort.Low, fast: true }

describe('the model a sub-agent pane shows', () => {
  it('is the recorded one until the operator picks', () => {
    expect(agentPickOf({ recorded: RECORDED, chosen: null })).toEqual({
      selection: { id: RECORDED.ref, effort: EEffort.High, fast: false },
      effortKnown: true,
    })
    expect(agentPickOf({ recorded: RECORDED, chosen: CHOSEN }).selection).toEqual(CHOSEN)
  })

  it('knows no effort for a log that recorded none', () => {
    const old = { ref: RECORDED.ref, label: RECORDED.label }
    expect(agentPickOf({ recorded: old, chosen: null }).effortKnown).toBe(false)
    expect(agentPickOf({ recorded: old, chosen: CHOSEN }).effortKnown).toBe(true)
  })

  it('settles a pick only when the log records that same pick', () => {
    expect(recordedMatches({ recorded: RECORDED, chosen: CHOSEN })).toBe(false)
    expect(
      recordedMatches({
        recorded: { ref: CHOSEN.id, label: 'GPT-5', effort: ECoreEffort.Low, fast: true },
        chosen: CHOSEN,
      }),
    ).toBe(true)
  })

  it('sends arguments the command accepts', () => {
    const command = agentModelCommandOf({ sessionId: 's1', agentId: 'a1', selection: CHOSEN })
    expect(command.name).toBe('agent-model-set')
    expect(agentModelSetArgs.parse(command.args)).toEqual({
      agentId: 'a1',
      model: 'openai/gpt-5',
      effort: ECoreEffort.Low,
      fast: true,
    })
  })
})
