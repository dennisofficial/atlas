import { describe, expect, it } from 'bun:test'

import {
  contextToneThresholdsOfSettings,
  DEFAULT_CONTEXT_TONE_THRESHOLDS,
  ESettingId,
} from '@dltech/atlas-core'
import { EContextRingTone } from '@dltech/atlas-ui/ai/context'

import { contextRingReadingOf } from '../context-ring-tone'

const thresholds = DEFAULT_CONTEXT_TONE_THRESHOLDS

describe('contextRingReadingOf', () => {
  it('turns red past the token threshold on a large window', () => {
    expect(contextRingReadingOf({ used: 412_000, window: 1_000_000, thresholds })).toEqual({
      tone: EContextRingTone.Danger,
      caption: '412k of 1M, red from 400k',
    })
  })

  it('turns yellow at the token threshold', () => {
    expect(contextRingReadingOf({ used: 236_000, window: 1_000_000, thresholds }).tone).toBe(
      EContextRingTone.Warning,
    )
  })

  it('stays neutral under every threshold', () => {
    expect(contextRingReadingOf({ used: 50_000, window: 1_000_000, thresholds }).tone).toBe(
      EContextRingTone.Neutral,
    )
  })

  it('has no caption before a call measured the window', () => {
    expect(contextRingReadingOf({ used: null, window: 200_000, thresholds })).toEqual({
      tone: EContextRingTone.Unknown,
      caption: null,
    })
  })

  it('follows the thresholds from personal settings', () => {
    const fromSettings = contextToneThresholdsOfSettings(
      new Map([
        [ESettingId.ContextWarnAt, 100],
        [ESettingId.ContextDangerAt, 150],
      ]),
    )

    expect(
      contextRingReadingOf({ used: 160_000, window: 1_000_000, thresholds: fromSettings }).tone,
    ).toBe(EContextRingTone.Danger)
  })
})
