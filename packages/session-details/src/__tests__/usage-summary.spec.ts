import { describe, expect, it } from 'bun:test'

import { elapsedLabelOf, sandboxCostLabelOf, usageSummaryOf } from '../usage-summary'

const NOW = Date.parse('2026-12-01T12:00:00.000Z')

const spend = {
  inputTokens: 2_000,
  uncachedInputTokens: 1_000,
  outputTokens: 1_200,
  cacheReadTokens: 1_000,
  cacheWriteTokens: 0,
  costUsd: 0.5,
}

const compute = { costUsd: 0.28, running: false, tick: null }

describe('usageSummaryOf', () => {
  it('reads spend, sandbox cost, elapsed time, tokens and cache into labels', () => {
    expect(
      usageSummaryOf({ spend, compute, startedAt: '2026-12-01T10:30:00.000Z', now: NOW }),
    ).toEqual({
      spent: '$0.50',
      sandbox: '$0.28',
      elapsed: '1h 30m',
      tokens: { input: '1.0k', output: '1.2k' },
      cached: { percent: 50, tokens: '1.0k' },
      hasSpend: true,
    })
  })

  it('is empty without spend, sandbox cost or a start time', () => {
    expect(
      usageSummaryOf({ spend: null, compute: undefined, startedAt: undefined, now: NOW }),
    ).toBeNull()
  })

  it('keeps the elapsed time alone when nothing was spent', () => {
    const summary = usageSummaryOf({
      spend: null,
      compute: undefined,
      startedAt: '2026-12-01T11:59:30.000Z',
      now: NOW,
    })
    expect(summary).toEqual({
      spent: null,
      sandbox: null,
      elapsed: '30s',
      tokens: null,
      cached: null,
      hasSpend: false,
    })
  })

  it('omits a missing price while keeping token stats', () => {
    const summary = usageSummaryOf({
      spend: { ...spend, costUsd: null },
      compute: undefined,
      startedAt: undefined,
      now: NOW,
    })
    expect(summary?.spent).toBeNull()
    expect(summary?.tokens).toEqual({ input: '1.0k', output: '1.2k' })
  })
})

describe('elapsedLabelOf', () => {
  it('rejects a missing or unparsable start and never goes negative', () => {
    expect(elapsedLabelOf({ startedAt: undefined, now: NOW })).toBeNull()
    expect(elapsedLabelOf({ startedAt: 'soon', now: NOW })).toBeNull()
    expect(elapsedLabelOf({ startedAt: '2026-12-01T13:00:00.000Z', now: NOW })).toBe('0s')
  })
})

describe('sandboxCostLabelOf', () => {
  it('has no label without a known cost', () => {
    expect(sandboxCostLabelOf({ compute: undefined, now: NOW })).toBeNull()
    expect(
      sandboxCostLabelOf({ compute: { costUsd: null, running: false, tick: null }, now: NOW }),
    ).toBeNull()
  })

  it('ages the cost of a running sandbox to now', () => {
    const running = {
      costUsd: 1,
      running: true,
      tick: { at: NOW - 3_600_000, rateUsdPerHour: 0.5 },
    }
    expect(sandboxCostLabelOf({ compute: running, now: NOW })).toBe('$1.50')
  })
})
