import { describe, expect, it } from 'bun:test'

import { dayTimeOf, timeWordsOf } from '../routine-day-words'

const NOW = Date.parse('2027-01-01T12:00:00.000Z')

describe('time words', () => {
  it('names the day relative to now in the given zone', () => {
    const words = (iso: string, timeZone = 'UTC') => timeWordsOf({ iso, now: NOW, timeZone })

    expect(words('2027-01-01T18:00:00.000Z')).toBe('Today at 18:00')
    expect(words('2027-01-02T07:00:00.000Z')).toBe('Tomorrow at 07:00')
    expect(words('2027-01-04T08:00:00.000Z')).toBe('Monday at 08:00')
    expect(words('2026-12-31T08:00:00.000Z')).toBe('Yesterday at 08:00')
    expect(words('2027-02-03T08:00:00.000Z')).toBe('3 Feb at 08:00')
    expect(words('2027-01-02T03:00:00.000Z', 'America/New_York')).toBe('Today at 22:00')
  })

  it('writes a run as a day and a time', () => {
    const line = (iso: string) => dayTimeOf({ iso, now: NOW, timeZone: 'UTC' })

    expect(line('2027-01-01T08:00:00.000Z')).toBe('Today · 08:00')
    expect(line('2026-12-28T08:00:00.000Z')).toBe('Monday · 08:00')
  })
})
