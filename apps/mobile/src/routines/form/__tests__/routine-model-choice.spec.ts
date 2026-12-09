import { describe, expect, it } from 'bun:test'

import type { IModelOption } from '../../../composer/model-options'
import {
  modelSelectionOfChoice,
  personalModelChoiceOf,
  routineModelChoiceOf,
} from '../routine-model-choice'

const model = (id: string, fast = false): IModelOption => ({
  id,
  label: id,
  provider: 'Anthropic',
  providerId: 'anthropic',
  monogram: 'A',
  efforts: ['low', 'medium', 'high'],
  context: '200K',
  rate: null,
  fast,
})

const MODELS = [model('anthropic/a', true), model('anthropic/b')]

describe('routine model choice', () => {
  it('maps a selection to a plain choice and back', () => {
    const choice = { id: 'anthropic/a', effort: 'high', fast: true }
    const selection = modelSelectionOfChoice({ models: MODELS, choice })
    expect(selection?.model.id).toBe('anthropic/a')
    expect(selection === null ? null : routineModelChoiceOf(selection)).toEqual(choice)
  })

  it('has no selection for the account default', () => {
    expect(
      modelSelectionOfChoice({ models: MODELS, choice: { id: '', effort: '', fast: false } }),
    ).toBeNull()
  })

  it('drops fast for a model without it', () => {
    const selection = modelSelectionOfChoice({
      models: MODELS,
      choice: { id: 'anthropic/b', effort: '', fast: true },
    })
    expect(selection?.fast).toBe(false)
    expect(selection?.effort).toBe('medium')
  })

  it('starts from the personal default model', () => {
    expect(
      personalModelChoiceOf({
        models: MODELS,
        personalId: 'anthropic/b',
        personalEffort: 'low',
        personalFast: false,
      }),
    ).toEqual({ id: 'anthropic/b', effort: 'low', fast: false })
  })

  it('has no personal choice without models', () => {
    expect(
      personalModelChoiceOf({
        models: [],
        personalId: '',
        personalEffort: '',
        personalFast: false,
      }),
    ).toBeNull()
  })
})
