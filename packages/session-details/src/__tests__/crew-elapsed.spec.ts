import { describe, expect, it } from 'bun:test'

import { crewClockRunsOf, crewElapsedOf } from '../crew-elapsed'

const START = '2026-12-01T10:00:00.000Z'
const MINUTE_MS = 60_000

describe('crewElapsedOf', () => {
  it('runs to now while the agent has not ended', () => {
    const now = Date.parse(START) + 5 * MINUTE_MS
    expect(crewElapsedOf({ startedAt: START, endedAt: undefined, now })).toBe('5m 0s')
  })

  it('stops at the end time', () => {
    const endedAt = '2026-12-01T10:02:00.000Z'
    const now = Date.parse(START) + 60 * MINUTE_MS
    expect(crewElapsedOf({ startedAt: START, endedAt, now })).toBe('2m 0s')
  })

  it('returns null for an unreadable start', () => {
    expect(crewElapsedOf({ startedAt: 'x', endedAt: undefined, now: 0 })).toBeNull()
  })
})

describe('crewClockRunsOf', () => {
  it('runs while any sub-agent has not ended', () => {
    expect(crewClockRunsOf([{ endedAt: START }, { endedAt: undefined }])).toBe(true)
  })

  it('stops when every sub-agent has ended', () => {
    expect(crewClockRunsOf([{ endedAt: START }])).toBe(false)
    expect(crewClockRunsOf([])).toBe(false)
  })
})
