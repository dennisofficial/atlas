import { describe, expect, it } from 'bun:test'

import { isPodTurnRunning, podFailureMessageOf } from '../pod-failure'

describe('isPodTurnRunning', () => {
  it('is false for a failure that carries no pod code', () => {
    expect(isPodTurnRunning(new Error('boom'))).toBe(false)
    expect(isPodTurnRunning(undefined)).toBe(false)
  })
})

describe('podFailureMessageOf', () => {
  it('uses the error message and drops an empty one', () => {
    expect(podFailureMessageOf(new Error('A shell is running'))).toBe('A shell is running')
    expect(podFailureMessageOf(new Error(''))).toBeUndefined()
    expect(podFailureMessageOf('text')).toBeUndefined()
  })
})
