import { describe, expect, it } from 'bun:test'

import { DEFAULT_CONTEXT_TONE_THRESHOLDS } from '../../../models/context-tone'
import { ESettingId } from '../../registry'
import { contextToneThresholdsOfSettings } from '../context-tone-settings'
import { encodeSettingValue } from '../setting-codec'
import { validateCloudSetting } from '../settings-registry'

describe('contextToneThresholdsOfSettings', () => {
  it('falls back to 200k and 400k when nothing is stored', () => {
    expect(contextToneThresholdsOfSettings(new Map())).toEqual(DEFAULT_CONTEXT_TONE_THRESHOLDS)
    expect(DEFAULT_CONTEXT_TONE_THRESHOLDS).toEqual({
      warnAtTokens: 200_000,
      dangerAtTokens: 400_000,
    })
  })

  it('reads the stored thousands as tokens, zero included', () => {
    const values = new Map([
      [ESettingId.ContextWarnAt, 0],
      [ESettingId.ContextDangerAt, 650],
    ])
    expect(contextToneThresholdsOfSettings(values)).toEqual({
      warnAtTokens: 0,
      dangerAtTokens: 650_000,
    })
  })

  it('ignores a stored value of the wrong type', () => {
    const values = new Map([[ESettingId.ContextWarnAt, 'loud']])
    expect(contextToneThresholdsOfSettings(values).warnAtTokens).toBe(200_000)
  })

  it('lets the API store a personal value inside the range and refuses one past it', () => {
    expect(
      validateCloudSetting({ key: ESettingId.ContextDangerAt, stored: encodeSettingValue(450) }).ok,
    ).toBe(true)
    expect(
      validateCloudSetting({ key: ESettingId.ContextWarnAt, stored: encodeSettingValue(5000) }).ok,
    ).toBe(false)
  })
})
