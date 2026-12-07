import { describe, expect, it } from 'bun:test'

import {
  contextToneCaptionOf,
  contextToneLimitsOf,
  contextToneOf,
  contextToneThresholdsOf,
  DEFAULT_CONTEXT_TONE_THRESHOLDS,
  EContextTone,
} from '../context-tone'

const MILLION = 1_000_000
const defaults = DEFAULT_CONTEXT_TONE_THRESHOLDS

describe('contextToneOf', () => {
  it('is unknown before the context is measured', () => {
    expect(contextToneOf({ used: null, window: MILLION, ...defaults })).toBe(EContextTone.Unknown)
  })

  it('turns yellow at 200k and red at 400k on a 1M window, long before its percentages', () => {
    expect(contextToneOf({ used: 199_999, window: MILLION, ...defaults })).toBe(
      EContextTone.Neutral,
    )
    expect(contextToneOf({ used: 200_000, window: MILLION, ...defaults })).toBe(
      EContextTone.Warning,
    )
    expect(contextToneOf({ used: 412_000, window: MILLION, ...defaults })).toBe(EContextTone.Danger)
  })

  it('keeps the percentages on a window small enough to reach them first', () => {
    const window = 200_000
    expect(contextToneOf({ used: 139_000, window, ...defaults })).toBe(EContextTone.Neutral)
    expect(contextToneOf({ used: 140_000, window, ...defaults })).toBe(EContextTone.Warning)
    expect(contextToneOf({ used: 180_000, window, ...defaults })).toBe(EContextTone.Danger)
  })

  it('leaves only the percentages when a token threshold is zero', () => {
    const off = contextToneThresholdsOf({ warnAtK: 0, dangerAtK: 0 })
    expect(contextToneOf({ used: 600_000, window: MILLION, ...off })).toBe(EContextTone.Neutral)
    expect(contextToneOf({ used: 700_000, window: MILLION, ...off })).toBe(EContextTone.Warning)
    expect(contextToneOf({ used: 900_000, window: MILLION, ...off })).toBe(EContextTone.Danger)
  })

  it('applies the token thresholds alone when the window is unknown', () => {
    expect(contextToneOf({ used: 250_000, window: null, ...defaults })).toBe(EContextTone.Warning)
    expect(contextToneOf({ used: 250_000, window: null, warnAtTokens: 0, dangerAtTokens: 0 })).toBe(
      EContextTone.Neutral,
    )
  })

  it('goes straight to red when the yellow size is set above the red one', () => {
    const swapped = contextToneThresholdsOf({ warnAtK: 500, dangerAtK: 300 })
    expect(contextToneLimitsOf({ window: MILLION, ...swapped })).toEqual({
      warnAt: 300_000,
      dangerAt: 300_000,
    })
    expect(contextToneOf({ used: 300_000, window: MILLION, ...swapped })).toBe(EContextTone.Danger)
  })
})

describe('contextToneCaptionOf', () => {
  it('names the size and the next colour step', () => {
    expect(contextToneCaptionOf({ used: 120_000, window: MILLION, ...defaults })).toBe(
      '120k of 1M, yellow from 200k',
    )
    expect(contextToneCaptionOf({ used: 250_000, window: MILLION, ...defaults })).toBe(
      '250k of 1M, red from 400k',
    )
    expect(contextToneCaptionOf({ used: 412_000, window: MILLION, ...defaults })).toBe(
      '412k of 1M, red from 400k',
    )
  })

  it('names the percentage limit in tokens when it comes first', () => {
    expect(contextToneCaptionOf({ used: 150_000, window: 200_000, ...defaults })).toBe(
      '150k of 200k, red from 180k',
    )
  })

  it('says nothing before the context is measured', () => {
    expect(contextToneCaptionOf({ used: null, window: MILLION, ...defaults })).toBeNull()
  })

  it('reads the size alone without a window or any threshold', () => {
    expect(
      contextToneCaptionOf({ used: 640, window: null, warnAtTokens: 0, dangerAtTokens: 0 }),
    ).toBe('640')
  })
})
