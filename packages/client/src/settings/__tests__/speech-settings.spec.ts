import { describe, expect, it } from 'bun:test'

import {
  DEFAULT_SPEECH_RATE_SETTING,
  DEFAULT_SPEECH_VOICE,
  ESpeechRate,
  ESpeechVoice,
} from '@dltech/atlas-core'

import {
  speechRateOf,
  speechRateSettingOf,
  speechSettingsChanges,
  speechSettingsFrom,
} from '../speech-settings'

describe('speech settings mapper', () => {
  it('reads the fallbacks when nothing is stored', () => {
    expect(speechSettingsFrom(new Map())).toEqual({
      voice: DEFAULT_SPEECH_VOICE,
      rate: DEFAULT_SPEECH_RATE_SETTING,
    })
  })

  it('reads Harry at 1.5x for a user who never chose', () => {
    expect(speechSettingsFrom(new Map())).toEqual({
      voice: ESpeechVoice.Harry,
      rate: ESpeechRate.OneAndHalf,
    })
  })

  it('writes the chosen voice and rate', () => {
    const saved = speechSettingsFrom(new Map())
    const draft = { ...saved, voice: ESpeechVoice.Ethan, rate: ESpeechRate.Double }
    expect(speechSettingsChanges({ saved, draft })).toEqual({
      'speech.voice': 'ethan',
      'speech.rate': '2',
    })
  })

  it('emits no changes when the draft matches the stored value', () => {
    const saved = speechSettingsFrom(
      new Map([
        ['speech.voice', 'sage'],
        ['speech.rate', '1.75'],
      ]),
    )
    expect(speechSettingsChanges({ saved, draft: saved })).toEqual({})
  })

  it('falls back when a stored value is outside the enum', () => {
    const settings = speechSettingsFrom(new Map([['speech.rate', '3']]))
    expect(settings.rate).toBe(DEFAULT_SPEECH_RATE_SETTING)
  })

  it('round-trips a rate setting to a player rate', () => {
    expect(speechRateOf(ESpeechRate.OneAndHalf)).toBe(1.5)
    expect(speechRateOf(ESpeechRate.Double)).toBe(2)
    expect(speechRateSettingOf(1.75)).toBe(ESpeechRate.OneAndThreeQuarters)
    expect(speechRateSettingOf(1)).toBe(ESpeechRate.Normal)
  })
})
