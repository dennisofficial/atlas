import { describe, expect, it } from 'bun:test'

import { commitAgeOf, initialsOf } from '../project-commits'

const NOW = Date.parse('2026-12-15T12:00:00.000Z')
const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
const ago = (ms: number): string => new Date(NOW - ms).toISOString()

describe('initialsOf', () => {
  it('takes the first two letters of a login', () => {
    expect(initialsOf('dltech')).toBe('DL')
  })

  it('takes one letter per word of a name', () => {
    expect(initialsOf('Ada King')).toBe('AK')
    expect(initialsOf('Ada King Lovelace')).toBe('AK')
  })

  it('splits on separators', () => {
    expect(initialsOf('dennis.lysenko')).toBe('DL')
    expect(initialsOf('dennis-lysenko')).toBe('DL')
  })

  it('answers a placeholder for a nameless author', () => {
    expect(initialsOf('   ')).toBe('?')
  })
})

describe('commitAgeOf', () => {
  it('counts minutes, hours, days, weeks, months and years', () => {
    expect(commitAgeOf({ iso: ago(5 * 60 * 1000), now: NOW })).toBe('5m')
    expect(commitAgeOf({ iso: ago(3 * HOUR_MS), now: NOW })).toBe('3h')
    expect(commitAgeOf({ iso: ago(2 * DAY_MS), now: NOW })).toBe('2d')
    expect(commitAgeOf({ iso: ago(21 * DAY_MS), now: NOW })).toBe('3w')
    expect(commitAgeOf({ iso: ago(70 * DAY_MS), now: NOW })).toBe('2mo')
    expect(commitAgeOf({ iso: ago(400 * DAY_MS), now: NOW })).toBe('1y')
  })

  it('never shows a future commit as negative', () => {
    expect(commitAgeOf({ iso: ago(-5 * HOUR_MS), now: NOW })).toBe('1m')
  })

  it('answers a placeholder for an unparsable date', () => {
    expect(commitAgeOf({ iso: 'not a date', now: NOW })).toBe('—')
  })
})
