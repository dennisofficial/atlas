import { describe, expect, it } from 'bun:test'
import { wantsPrEvent } from './github-event-filter'

const delivers = (events: readonly string[], kind: string): boolean =>
  wantsPrEvent({ events, kind })

const DISCUSSION = ['comment', 'review', 'review-comment']
const PULL_REQUEST_STATE = [
  'verdict',
  'ci-restarted',
  'mergeability',
  'merge-queue',
  'auto-merge-off',
  'state',
]

describe('wantsPrEvent', () => {
  it('delivers every kind to a row with no filter', () => {
    for (const kind of [...DISCUSSION, ...PULL_REQUEST_STATE]) expect(delivers([], kind)).toBe(true)
  })

  it('delivers CI, conflicts, the merge queue and the end state to every filter', () => {
    for (const events of [['state'], ['comments'], ['ci'], ['mergeability']]) {
      for (const kind of PULL_REQUEST_STATE) expect(delivers(events, kind)).toBe(true)
    }
  })

  it('leaves the discussion out only when the filter leaves comments out', () => {
    for (const kind of DISCUSSION) {
      expect(delivers(['comments'], kind)).toBe(true)
      expect(delivers(['state'], kind)).toBe(false)
    }
  })

  it('delivers an unknown kind only to a row with no filter', () => {
    expect(delivers([], 'mergeable')).toBe(true)
    expect(delivers(['state'], 'mergeable')).toBe(false)
  })
})
