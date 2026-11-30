import { describe, expect, it } from 'bun:test'

import { relativeTimeOf } from '../relative-time'

const NOW = Date.parse('2026-11-30T12:00:00Z')
const SECOND = 1000
const DAY = 86_400 * SECOND
const ago = (ms: number) => new Date(NOW - ms).toISOString()

describe('relativeTimeOf', () => {
  it.each([
    [0, 'just now'],
    [59 * SECOND, 'just now'],
    [59.5 * SECOND, '1m ago'],
    [59 * 60 * SECOND, '59m ago'],
    [3_600 * SECOND, '1h ago'],
    [DAY - SECOND, '23h ago'],
    [DAY, '1d ago'],
    [6 * DAY, '6d ago'],
    [7 * DAY, '1w ago'],
    [29 * DAY, '4w ago'],
    [30 * DAY, '1mo ago'],
    [364 * DAY, '12mo ago'],
    [365 * DAY, '1y ago'],
    [800 * DAY, '2y ago'],
  ])('labels %i ms ago as %s', (elapsed, label) => {
    expect(relativeTimeOf({ iso: ago(elapsed), now: NOW })).toBe(label)
  })

  it('clamps a future time to just now', () => {
    expect(relativeTimeOf({ iso: ago(-5 * DAY), now: NOW })).toBe('just now')
  })

  it('shows a dash for an unreadable time', () => {
    expect(relativeTimeOf({ iso: 'not a date', now: NOW })).toBe('—')
  })
})
