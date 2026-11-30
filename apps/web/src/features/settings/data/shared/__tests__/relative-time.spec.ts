import { describe, expect, it } from 'bun:test'

import { daysUntil, relativeTimeOf } from '../relative-time'

const NOW = Date.parse('2026-11-30T12:00:00Z')
const DAY = 86_400_000
const ago = (ms: number) => new Date(NOW - ms).toISOString()

describe('relativeTimeOf', () => {
  it('rounds to the second, then buckets by minute, hour, day, week, month and year', () => {
    expect(relativeTimeOf({ iso: ago(59_500), now: NOW })).toBe('1m ago')
    expect(relativeTimeOf({ iso: ago(6 * DAY), now: NOW })).toBe('6d ago')
    expect(relativeTimeOf({ iso: ago(29 * DAY), now: NOW })).toBe('4w ago')
    expect(relativeTimeOf({ iso: ago(364 * DAY), now: NOW })).toBe('12mo ago')
    expect(relativeTimeOf({ iso: ago(365 * DAY), now: NOW })).toBe('1y ago')
  })

  it('clamps a future time to just now and shows a dash for an unreadable time', () => {
    expect(relativeTimeOf({ iso: ago(-DAY), now: NOW })).toBe('just now')
    expect(relativeTimeOf({ iso: 'not a date', now: NOW })).toBe('—')
  })
})

describe('daysUntil', () => {
  it('rounds whole days up and clamps the past and unreadable times to 0', () => {
    expect(daysUntil({ iso: ago(-DAY), now: NOW })).toBe(1)
    expect(daysUntil({ iso: ago(-DAY - 1), now: NOW })).toBe(2)
    expect(daysUntil({ iso: ago(DAY), now: NOW })).toBe(0)
    expect(daysUntil({ iso: 'not a date', now: NOW })).toBe(0)
  })
})
