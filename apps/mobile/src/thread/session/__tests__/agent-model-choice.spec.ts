import { EEffort } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { type IModelOption, selectionOf } from '../../../composer/model-options'
import {
  agentModelSetArgsOf,
  isRecordedSelection,
  isTuningKnown,
  recordedSelectionOf,
} from '../agent-model-choice'

const option = (overrides: Partial<IModelOption> & Pick<IModelOption, 'id'>): IModelOption => ({
  label: overrides.id,
  provider: 'Anthropic',
  providerId: 'anthropic',
  monogram: 'A',
  efforts: ['low', 'high'],
  context: '200k',
  rate: null,
  fast: false,
  ...overrides,
})

const MODELS = [
  option({ id: 'anthropic/opus', fast: true }),
  option({ id: 'anthropic/haiku', efforts: [] }),
]

const picked = (args: { modelId: string; effort: string | null; fast?: boolean }) => {
  const selection = selectionOf({ models: MODELS, fast: false, ...args })
  if (selection === null) throw new Error(`no model ${args.modelId}`)
  return selection
}

describe('agentModelSetArgsOf', () => {
  it('names the sub-agent, the model and the effort', () => {
    const selection = picked({ modelId: 'anthropic/opus', effort: 'high' })
    expect(agentModelSetArgsOf({ agentId: 'a1', selection })).toEqual({
      agentId: 'a1',
      model: 'anthropic/opus',
      effort: EEffort.High,
    })
  })

  it('sends fast only when it is on', () => {
    const selection = picked({ modelId: 'anthropic/opus', effort: 'low', fast: true })
    expect(agentModelSetArgsOf({ agentId: 'a1', selection }).fast).toBe(true)
  })

  it('sends a valid effort for a model that has none', () => {
    const selection = picked({ modelId: 'anthropic/haiku', effort: null })
    expect(agentModelSetArgsOf({ agentId: 'a1', selection }).effort).toBe(EEffort.Medium)
  })
})

describe('recordedSelectionOf', () => {
  it('reads the recorded model, effort and fast', () => {
    const selection = recordedSelectionOf({
      models: MODELS,
      recorded: { ref: 'anthropic/opus', label: 'Opus', effort: EEffort.High, fast: true },
    })
    expect(selection?.effort).toBe('high')
    expect(selection?.fast).toBe(true)
  })

  it('still offers a valid effort when the log has none', () => {
    const selection = recordedSelectionOf({
      models: MODELS,
      recorded: { ref: 'anthropic/opus', label: 'Opus' },
    })
    expect(selection?.effort).toBe('high')
  })

  it('is nothing for a model this account does not offer', () => {
    const recorded = { ref: 'openai/gone', label: 'Gone' }
    expect(recordedSelectionOf({ models: MODELS, recorded })).toBeNull()
  })
})

describe('isRecordedSelection', () => {
  const selection = picked({ modelId: 'anthropic/opus', effort: 'high' })

  it('matches once the log carries the same model, effort and fast', () => {
    const recorded = { ref: 'anthropic/opus', label: 'Opus', effort: EEffort.High }
    expect(isRecordedSelection({ recorded, selection })).toBe(true)
  })

  it('does not match another effort, another model or no record', () => {
    const effort = { ref: 'anthropic/opus', label: 'Opus', effort: EEffort.Low }
    const model = { ref: 'anthropic/haiku', label: 'Haiku', effort: EEffort.High }
    expect(isRecordedSelection({ recorded: effort, selection })).toBe(false)
    expect(isRecordedSelection({ recorded: model, selection })).toBe(false)
    expect(isRecordedSelection({ recorded: undefined, selection })).toBe(false)
  })
})

describe('isTuningKnown', () => {
  const recorded = { ref: 'anthropic/opus', label: 'Opus' }

  it('hides effort and fast while the log has no effort', () => {
    expect(isTuningKnown({ recorded, chosen: undefined })).toBe(false)
  })

  it('shows them after a pick, or when the log has the effort', () => {
    const chosen = picked({ modelId: 'anthropic/opus', effort: 'low' })
    expect(isTuningKnown({ recorded, chosen })).toBe(true)
    expect(
      isTuningKnown({ recorded: { ...recorded, effort: EEffort.Low }, chosen: undefined }),
    ).toBe(true)
  })
})
