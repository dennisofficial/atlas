import { describe, expect, it } from 'bun:test'

import {
  nearlyFullOf,
  SUMMARY_RETRY_GROWTH_TOKENS,
  SUMMARY_WINDOW_PERCENT,
  summaryDueOf,
  summaryThresholdOf,
} from '../summary-policy'

const ON = { enabled: true, atTokens: 400_000 }

describe('summaryThresholdOf', () => {
  it('is the configured size on a large window', () => {
    expect(summaryThresholdOf({ settings: ON, window: 1_000_000 })).toBe(400_000)
  })

  it('is capped at a share of a small window', () => {
    expect(summaryThresholdOf({ settings: ON, window: 200_000 })).toBe(
      (200_000 * SUMMARY_WINDOW_PERCENT) / 100,
    )
  })

  it('is the configured size when the window is unknown', () => {
    expect(summaryThresholdOf({ settings: ON, window: null })).toBe(400_000)
  })

  it('is undefined when the toggle or the size is off', () => {
    expect(
      summaryThresholdOf({ settings: { ...ON, enabled: false }, window: 1_000_000 }),
    ).toBeUndefined()
    expect(
      summaryThresholdOf({ settings: { ...ON, atTokens: 0 }, window: 1_000_000 }),
    ).toBeUndefined()
  })
})

describe('summaryDueOf', () => {
  it('is due at the threshold and not below it', () => {
    expect(summaryDueOf({ used: 399_999, window: 1_000_000, settings: ON })).toBe(false)
    expect(summaryDueOf({ used: 400_000, window: 1_000_000, settings: ON })).toBe(true)
  })

  it('is due earlier on a small window', () => {
    expect(summaryDueOf({ used: 140_000, window: 200_000, settings: ON })).toBe(true)
    expect(summaryDueOf({ used: 139_000, window: 200_000, settings: ON })).toBe(false)
  })

  it('waits for the context to grow before retrying a failed summary', () => {
    const failedAtTokens = 410_000

    expect(
      summaryDueOf({
        used: failedAtTokens + SUMMARY_RETRY_GROWTH_TOKENS - 1,
        window: 1_000_000,
        settings: ON,
        failedAtTokens,
      }),
    ).toBe(false)
    expect(
      summaryDueOf({
        used: failedAtTokens + SUMMARY_RETRY_GROWTH_TOKENS,
        window: 1_000_000,
        settings: ON,
        failedAtTokens,
      }),
    ).toBe(true)
  })

  it('is never due without a reading', () => {
    expect(summaryDueOf({ used: null, window: 1_000_000, settings: ON })).toBe(false)
  })
})

describe('nearlyFullOf', () => {
  it('is true at ninety percent of the window', () => {
    expect(nearlyFullOf({ used: 899_999, window: 1_000_000 })).toBe(false)
    expect(nearlyFullOf({ used: 900_000, window: 1_000_000 })).toBe(true)
  })

  it('is false without a window', () => {
    expect(nearlyFullOf({ used: 900_000, window: null })).toBe(false)
  })
})

describe('the growth gap on a small window', () => {
  it('is a twentieth of the window, up to the full gap', () => {
    const failedAtTokens = 95_000

    expect(summaryDueOf({ used: 99_999, window: 100_000, settings: ON, failedAtTokens })).toBe(
      false,
    )
    expect(summaryDueOf({ used: 100_000, window: 100_000, settings: ON, failedAtTokens })).toBe(
      true,
    )
  })

  it('stays the full gap on a wide window', () => {
    const failedAtTokens = 950_000

    expect(summaryDueOf({ used: 999_999, window: 2_000_000, settings: ON, failedAtTokens })).toBe(
      false,
    )
    expect(summaryDueOf({ used: 1_000_000, window: 2_000_000, settings: ON, failedAtTokens })).toBe(
      true,
    )
  })
})

describe('summaryDueOf after a summary landed', () => {
  it('waits for the growth gap below the nearly-full line', () => {
    const doneAtTokens = 710_000

    expect(summaryDueOf({ used: 720_000, window: 1_000_000, settings: ON, doneAtTokens })).toBe(
      false,
    )
    expect(summaryDueOf({ used: 760_000, window: 1_000_000, settings: ON, doneAtTokens })).toBe(
      true,
    )
  })

  it('does not wait for growth once the request is nearly full', () => {
    expect(
      summaryDueOf({ used: 950_000, window: 1_000_000, settings: ON, doneAtTokens: 949_000 }),
    ).toBe(true)
  })
})
