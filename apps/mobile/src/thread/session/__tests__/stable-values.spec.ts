import { describe, expect, test } from 'bun:test'

import { sameAgentLinks, sameSet, sameSummarisePoints, stableOf } from '../stable-values'

const linksOf = (entries: [string, string][]) => ({
  byEventId: new Map(entries),
  byCallId: new Map<string, string>(),
})

describe('stableOf', () => {
  test('keeps the previous agent links when a new event leaves them unchanged', () => {
    const previous = linksOf([['e1', 'a1']])
    const next = linksOf([['e1', 'a1']])
    expect(stableOf({ previous, next, same: sameAgentLinks })).toBe(previous)
  })

  test('takes the new agent links when an agent is added', () => {
    const previous = linksOf([['e1', 'a1']])
    const next = linksOf([
      ['e1', 'a1'],
      ['e2', 'a2'],
    ])
    expect(stableOf({ previous, next, same: sameAgentLinks })).toBe(next)
  })

  test('keeps equal rewind points and takes changed ones', () => {
    const previous = new Set(['u1', 'u2'])
    expect(stableOf({ previous, next: new Set(['u2', 'u1']), same: sameSet })).toBe(previous)
    const grown = new Set(['u1', 'u2', 'u3'])
    expect(stableOf({ previous, next: grown, same: sameSet })).toBe(grown)
  })

  test('compares summarise points by reach', () => {
    const previous = new Map([['u1', { throughSeq: 4, messages: 2 }]])
    const same = new Map([['u1', { throughSeq: 4, messages: 2 }]])
    const moved = new Map([['u1', { throughSeq: 9, messages: 3 }]])
    expect(stableOf({ previous, next: same, same: sameSummarisePoints })).toBe(previous)
    expect(stableOf({ previous, next: moved, same: sameSummarisePoints })).toBe(moved)
  })
})
