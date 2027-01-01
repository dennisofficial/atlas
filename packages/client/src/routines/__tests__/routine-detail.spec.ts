import { describe, expect, it } from 'bun:test'

import { routineModelLineOf } from '../routine-detail'

const MODELS = [{ id: 'anthropic/claude-opus', label: 'Opus' }]

describe('routineModelLineOf', () => {
  it('names the account default when the routine pins no model', () => {
    expect(
      routineModelLineOf({ routine: { model: null, effort: null, fast: null }, models: MODELS }),
    ).toEqual({
      label: 'Account default',
      details: [],
    })
  })

  it('uses the picker label, then the effort and fast', () => {
    expect(
      routineModelLineOf({
        routine: { model: 'anthropic/claude-opus', effort: 'high', fast: true },
        models: MODELS,
      }),
    ).toEqual({ label: 'Opus', details: ['high effort', 'fast'] })
  })

  it('falls back to the model id when the picker does not list it', () => {
    expect(
      routineModelLineOf({
        routine: { model: 'openai/gpt', effort: null, fast: false },
        models: MODELS,
      }).label,
    ).toBe('openai/gpt')
  })
})
