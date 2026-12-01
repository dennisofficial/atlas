import { describe, expect, it } from 'bun:test'

import { actionFailureTextOf } from '../action-failure'

describe('actionFailureTextOf', () => {
  it('uses the error message when there is one', () => {
    expect(actionFailureTextOf(new Error('Not allowed'))).toBe('Not allowed')
  })

  it('falls back to a short line otherwise', () => {
    expect(actionFailureTextOf(new Error(''))).toBe('The action failed')
    expect(actionFailureTextOf('x')).toBe('The action failed')
  })
})
