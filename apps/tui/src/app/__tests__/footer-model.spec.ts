import { describe, expect, test } from 'bun:test'

import { DEFAULT_CONTEXT_TONE_THRESHOLDS, EContextTone, EEffort } from '@dltech/atlas-core'

import { contextToneThresholdsOfPreferences } from '../context-tone-provider'
import { effortOf, footerContextOf, footerLayoutOf } from '../footer-model'

const thresholds = DEFAULT_CONTEXT_TONE_THRESHOLDS

const MILLION = 1_000_000

const reading = (args: { used: number; limit: number }) => ({ ...args, breakdown: [] })

const textOf = (args: { used: number; limit: number; preferences?: Record<string, unknown> }) =>
  footerLayoutOf({
    width: 200,
    model: 'Claude Opus 5',
    effort: EEffort.High,
    fast: false,
    items: [],
    context: footerContextOf({
      reading: reading(args),
      thresholds:
        args.preferences === undefined
          ? thresholds
          : contextToneThresholdsOfPreferences(args.preferences),
    }),
  }).instruments.context?.text

describe('the footer model', () => {
  test('names a rung from the row and falls back to medium', () => {
    expect(effortOf('high')).toBe(EEffort.High)
    expect(effortOf('nope')).toBe(EEffort.Medium)
  })

  test('a null reading draws an unmeasured context', () => {
    expect(footerContextOf({ reading: null, thresholds })).toEqual({
      percent: null,
      tone: EContextTone.Unknown,
    })
  })

  test('a measured reading draws a percentage', () => {
    const context = footerContextOf({
      reading: reading({ used: 50_000, limit: 200_000 }),
      thresholds,
    })
    expect(context.percent).toBe(25)
    expect(context.tokensUsed).toBe(50_000)
    expect(context.tone).toBe(EContextTone.Neutral)
  })

  test('lays the facts and the context into one row when they fit', () => {
    const layout = footerLayoutOf({
      width: 100,
      model: 'Claude Sonnet 4.5',
      effort: EEffort.High,
      fast: false,
      items: [],
      context: { percent: 25, tone: EContextTone.Neutral },
    })
    expect(layout.instruments.model).toBe('Claude Sonnet 4.5')
    expect(layout.instruments.rows).toBe(1)
  })
})

describe('the footer tone in a 1M window', () => {
  const toneAt = (used: number): EContextTone =>
    footerContextOf({ reading: reading({ used, limit: MILLION }), thresholds }).tone

  test('stays neutral below 200k', () => {
    expect(toneAt(199_000)).toBe(EContextTone.Neutral)
    expect(textOf({ used: 199_000, limit: MILLION })).toBe('199.0k 20%')
  })

  test('warns from 200k and spells out the rotate hint', () => {
    expect(toneAt(200_000)).toBe(EContextTone.Warning)
    expect(textOf({ used: 200_000, limit: MILLION })).toBe('context 200.0k 20% — /rotate to rotate')
  })

  test('turns red from 400k', () => {
    expect(toneAt(400_000)).toBe(EContextTone.Danger)
    expect(textOf({ used: 400_000, limit: MILLION })).toBe('context 400.0k 40% — /rotate to rotate')
  })
})

describe('the footer tone in a 200k window', () => {
  test('warns at 70% of the window, before the token threshold', () => {
    const context = footerContextOf({
      reading: reading({ used: 140_000, limit: 200_000 }),
      thresholds,
    })
    expect(context.tone).toBe(EContextTone.Warning)
  })
})

describe('thresholds from the preferences', () => {
  test('reach the footer', () => {
    const preferences = { 'context.warnAt': 100, 'context.dangerAt': 150 }
    expect(textOf({ used: 99_000, limit: MILLION, preferences })).toBe('99.0k 10%')
    expect(textOf({ used: 120_000, limit: MILLION, preferences })).toBe(
      'context 120.0k 12% — /rotate to rotate',
    )
    const tone = footerContextOf({
      reading: reading({ used: 150_000, limit: MILLION }),
      thresholds: contextToneThresholdsOfPreferences(preferences),
    }).tone
    expect(tone).toBe(EContextTone.Danger)
  })

  test('fall back to the defaults when nothing is set', () => {
    expect(contextToneThresholdsOfPreferences({})).toEqual(DEFAULT_CONTEXT_TONE_THRESHOLDS)
  })
})
