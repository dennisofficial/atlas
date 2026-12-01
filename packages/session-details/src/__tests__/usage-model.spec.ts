import { describe, expect, it } from 'bun:test'

import { cacheHitRateOf, tokenStatsOf } from '../usage-model'

const emptySpend = {
  inputTokens: 0,
  uncachedInputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  costUsd: null,
}

describe('cacheHitRateOf', () => {
  it('omits the rate before there are input tokens', () => {
    expect(cacheHitRateOf(null)).toBeNull()
    expect(cacheHitRateOf(emptySpend)).toBeNull()
    expect(cacheHitRateOf({ ...emptySpend, outputTokens: 100 })).toBeNull()
  })

  it('counts cache writes once, inside uncached input', () => {
    expect(
      cacheHitRateOf({
        ...emptySpend,
        inputTokens: 100_000,
        cacheReadTokens: 80_000,
        uncachedInputTokens: 20_000,
        cacheWriteTokens: 15_000,
      }),
    ).toBe(80)
  })

  it('rounds the percentage to a whole number', () => {
    expect(
      cacheHitRateOf({
        ...emptySpend,
        inputTokens: 150_000,
        cacheReadTokens: 100_000,
        uncachedInputTokens: 50_000,
      }),
    ).toBe(67)
  })

  it('shows zero and full cache hit rates', () => {
    expect(cacheHitRateOf({ ...emptySpend, inputTokens: 100, uncachedInputTokens: 100 })).toBe(0)
    expect(cacheHitRateOf({ ...emptySpend, inputTokens: 100, cacheReadTokens: 100 })).toBe(100)
  })
})

describe('tokenStatsOf', () => {
  it('shows uncached input, output and cache only when read', () => {
    const base = {
      inputTokens: 1500,
      outputTokens: 200,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      uncachedInputTokens: 1500,
      costUsd: null,
    }
    expect(tokenStatsOf(base)).toEqual({ input: '1.5k', output: '200', cached: null })
    expect(tokenStatsOf({ ...base, cacheReadTokens: 500, uncachedInputTokens: 1000 })).toEqual({
      input: '1.0k',
      output: '200',
      cached: '500',
    })
    expect(tokenStatsOf({ ...base, inputTokens: 0, outputTokens: 0 })).toBeNull()
    expect(
      tokenStatsOf({
        ...base,
        inputTokens: 2_500_000_000,
        uncachedInputTokens: 2_500_000_000,
        outputTokens: 45_840_200,
        cacheReadTokens: 1_000_000,
      }),
    ).toEqual({ input: '2.50b', output: '45.84m', cached: '1.00m' })
  })
})
