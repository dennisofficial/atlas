import { describe, expect, it } from 'bun:test'
import { usageSummaryOf } from '@dltech/atlas-session-details'

import {
  ELAPSED_TICK_MS,
  SANDBOX_TICK_MS,
  startedAtOf,
  usageStatsOf,
  usageTickOf,
} from '../usage-model'

const SPEND = {
  inputTokens: 5000,
  outputTokens: 1200,
  cacheReadTokens: 3000,
  cacheWriteTokens: 0,
  uncachedInputTokens: 2000,
  costUsd: 1.5,
}

describe('startedAtOf', () => {
  const rows = [
    { sessionId: 'a', createdAt: '2026-12-01T10:00:00.000Z' },
    { sessionId: 'b', createdAt: '2026-12-01T11:00:00.000Z' },
  ]

  it('reads the creation time of the session row', () => {
    expect(startedAtOf({ rows, sessionId: 'b' })).toBe('2026-12-01T11:00:00.000Z')
  })

  it('is undefined before the rows load or without a match', () => {
    expect(startedAtOf({ rows: undefined, sessionId: 'a' })).toBeUndefined()
    expect(startedAtOf({ rows, sessionId: 'c' })).toBeUndefined()
  })
})

describe('usageTickOf', () => {
  it('ticks fast while the sandbox bills', () => {
    const compute = { costUsd: 0.1, running: true, tick: { at: 0, rateUsdPerHour: 1 } }
    expect(usageTickOf({ compute, startedAt: undefined })).toEqual({
      enabled: true,
      tickMs: SANDBOX_TICK_MS,
    })
  })

  it('ticks slowly for the elapsed time alone', () => {
    const compute = { costUsd: null, running: false, tick: null }
    expect(usageTickOf({ compute, startedAt: '2026-12-01T10:00:00.000Z' })).toEqual({
      enabled: true,
      tickMs: ELAPSED_TICK_MS,
    })
  })

  it('does not tick with nothing running', () => {
    expect(usageTickOf({ compute: undefined, startedAt: undefined }).enabled).toBe(false)
  })
})

describe('usageStatsOf', () => {
  it('lists the stats the summary holds, in web order', () => {
    const summary = usageSummaryOf({
      spend: SPEND,
      compute: undefined,
      startedAt: '2026-12-01T10:00:00.000Z',
      now: Date.parse('2026-12-01T10:05:00.000Z'),
    })
    if (summary === null) throw new Error('expected a summary')
    expect(usageStatsOf(summary).map((stat) => stat.label)).toEqual([
      'Spent',
      'Running',
      'In',
      'Out',
      'Cached',
    ])
    expect(usageStatsOf(summary).find((stat) => stat.label === 'Cached')?.value).toBe('60%')
  })

  it('omits what is missing', () => {
    const summary = usageSummaryOf({
      spend: null,
      compute: undefined,
      startedAt: '2026-12-01T10:00:00.000Z',
      now: Date.parse('2026-12-01T10:00:30.000Z'),
    })
    if (summary === null) throw new Error('expected a summary')
    expect(usageStatsOf(summary)).toEqual([{ label: 'Running', value: '30s' }])
  })
})
