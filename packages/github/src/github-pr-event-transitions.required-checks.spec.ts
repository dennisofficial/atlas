import { describe, expect, it } from 'bun:test'
import {
  headSettled,
  verdictMergeability,
  type PrTransitionSnapshot,
} from './github-pr-event-transitions'

describe('headSettled', () => {
  it('needs nothing running, something completed and no missing required check', () => {
    const green: PrTransitionSnapshot = {
      state: 'open',
      headSha: 'abc',
      checksRunning: 0,
      checksPassed: 1,
      checksFailed: 0,
      checksIgnored: 0,
      mergeable: null,
    }
    expect(headSettled(green)).toBe(true)
    expect(headSettled({ ...green, checksRunning: 1 })).toBe(false)
    expect(headSettled({ ...green, checksPassed: 0 })).toBe(false)
    expect(headSettled({ ...green, missingRequiredChecks: 1 })).toBe(false)
    expect(headSettled({ ...green, missingRequiredChecks: 0 })).toBe(true)
    expect(headSettled({ ...green, checksPassed: 0, checksIgnored: 2 })).toBe(true)
  })
})

describe('verdictMergeability', () => {
  const settled: PrTransitionSnapshot = {
    state: 'open',
    headSha: 'abc',
    checksRunning: 0,
    checksPassed: 3,
    checksFailed: 0,
    checksIgnored: 0,
    mergeable: true,
  }

  it('says mergeable only when GitHub reports a clean merge state', () => {
    expect(verdictMergeability({ ...settled, mergeClean: true })).toEqual({ mergeable: true })
    expect(verdictMergeability({ ...settled, mergeClean: false })).toEqual({})
    expect(verdictMergeability({ ...settled, mergeClean: null })).toEqual({})
    expect(verdictMergeability(settled)).toEqual({})
  })
})
