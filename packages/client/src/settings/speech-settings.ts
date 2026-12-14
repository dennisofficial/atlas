import {
  DEFAULT_SPEECH_RATE_SETTING,
  DEFAULT_SPEECH_VOICE,
  ESpeechRate,
  ESpeechVoice,
  type TSpeechRate,
} from '@dltech/atlas-core'

import {
  diffChanges,
  settingString,
  type ISettingChanges,
  type ISettingValues,
} from './setting-values'

export type ISpeechSettings = { voice: ESpeechVoice; rate: ESpeechRate }

export const SPEECH_SETTING_KEYS = {
  voice: 'speech.voice',
  rate: 'speech.rate',
} as const satisfies Record<keyof ISpeechSettings, string>

const RATE_BY_SETTING: Record<ESpeechRate, TSpeechRate> = {
  [ESpeechRate.Normal]: 1,
  [ESpeechRate.OneAndQuarter]: 1.25,
  [ESpeechRate.OneAndHalf]: 1.5,
  [ESpeechRate.OneAndThreeQuarters]: 1.75,
  [ESpeechRate.Double]: 2,
}

const SETTING_BY_RATE: Record<TSpeechRate, ESpeechRate> = {
  1: ESpeechRate.Normal,
  1.25: ESpeechRate.OneAndQuarter,
  1.5: ESpeechRate.OneAndHalf,
  1.75: ESpeechRate.OneAndThreeQuarters,
  2: ESpeechRate.Double,
}

const oneOf = <TValue extends string>(
  values: Record<string, TValue>,
  value: string,
  fallback: TValue,
): TValue => Object.values(values).find((entry) => entry === value) ?? fallback

export function speechRateOf(setting: ESpeechRate): TSpeechRate {
  return RATE_BY_SETTING[setting]
}

export function speechRateSettingOf(rate: TSpeechRate): ESpeechRate {
  return SETTING_BY_RATE[rate]
}

export function speechSettingsFrom(values: ISettingValues): ISpeechSettings {
  return {
    voice: oneOf(
      ESpeechVoice,
      settingString({ values, key: SPEECH_SETTING_KEYS.voice }),
      DEFAULT_SPEECH_VOICE,
    ),
    rate: oneOf(
      ESpeechRate,
      settingString({ values, key: SPEECH_SETTING_KEYS.rate }),
      DEFAULT_SPEECH_RATE_SETTING,
    ),
  }
}

export function speechSettingsChanges(args: {
  saved: ISpeechSettings
  draft: ISpeechSettings
}): ISettingChanges {
  return diffChanges({
    saved: {
      [SPEECH_SETTING_KEYS.voice]: args.saved.voice,
      [SPEECH_SETTING_KEYS.rate]: args.saved.rate,
    },
    draft: {
      [SPEECH_SETTING_KEYS.voice]: args.draft.voice,
      [SPEECH_SETTING_KEYS.rate]: args.draft.rate,
    },
  })
}
