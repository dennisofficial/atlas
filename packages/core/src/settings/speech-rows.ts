import {
  DEFAULT_SPEECH_RATE_SETTING,
  DEFAULT_SPEECH_VOICE,
  ESpeechVoice,
} from './cloud/setting-enums'
import { ESettingPage, type SettingDefinition } from './definition'
import { ESettingId } from './setting-id'
import { ESettingKind } from './value'

const VOICE_OPTIONS = [
  { value: ESpeechVoice.Harper, label: 'Harper', detail: 'warm' },
  { value: ESpeechVoice.Ethan, label: 'Ethan' },
  { value: ESpeechVoice.Grant, label: 'Grant' },
  { value: ESpeechVoice.Sage, label: 'Sage' },
  { value: ESpeechVoice.Emily, label: 'Emily' },
  { value: ESpeechVoice.Harry, label: 'Harry' },
] as const

export const SPEECH_ROWS: readonly SettingDefinition[] = [
  {
    id: ESettingId.SpeechVoice,
    page: ESettingPage.General,
    group: 'Read aloud',
    label: 'Voice',
    description:
      'Which voice reads replies aloud. Only voices that support Zero Data Retention are offered, because the gateway refuses the rest. Synthesis uses your own AI Gateway key.',
    kind: ESettingKind.Choice,
    fallback: DEFAULT_SPEECH_VOICE,
    options: VOICE_OPTIONS,
  },
  {
    id: ESettingId.SpeechRate,
    page: ESettingPage.General,
    group: 'Read aloud',
    label: 'Speed',
    description:
      'How fast replies are read aloud. The audio is cached at its normal speed and the player applies this on top, so changing it never asks the gateway again.',
    kind: ESettingKind.Choice,
    fallback: DEFAULT_SPEECH_RATE_SETTING,
    options: [
      { value: '1', label: '1\u00d7', detail: 'normal' },
      { value: '1.25', label: '1.25\u00d7' },
      { value: '1.5', label: '1.5\u00d7', detail: 'default' },
      { value: '1.75', label: '1.75\u00d7' },
      { value: '2', label: '2\u00d7', detail: 'fastest' },
    ],
  },
]
