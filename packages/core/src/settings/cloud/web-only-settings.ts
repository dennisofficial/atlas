import { z } from 'zod'

import { EMergePolicy, FACTORY_MERGE_POLICY_SETTING } from '../../factory/settings'
import type { CloudSettingEntry } from './setting-entry'
import { ESettingConsumer, settingEntry } from './setting-entry'
import {
  DEFAULT_SPEECH_RATE_SETTING,
  DEFAULT_SPEECH_VOICE,
  EFileIconStyle,
  ESpeechRate,
  ESpeechVoice,
  ETheme,
  NOTIFY_CHANNEL_IDS,
  NOTIFY_EVENT_IDS,
  QUIET_HOUR_PATTERN,
} from './setting-enums'

const webEntry = (args: {
  key: string
  schema: CloudSettingEntry['schema']
  fallback: CloudSettingEntry['fallback']
}): [string, CloudSettingEntry] => settingEntry({ ...args, consumer: ESettingConsumer.None })

const boolEntry = (args: { key: string; fallback: boolean }) =>
  webEntry({ key: args.key, schema: z.boolean(), fallback: args.fallback })

const NOTIFY_DEFAULTS: Record<(typeof NOTIFY_EVENT_IDS)[number], readonly boolean[]> = {
  finished: [true, true, false],
  approval: [true, true, true],
  errored: [true, true, true],
  checks: [true, false, true],
  mention: [true, true, true],
  paused: [true, false, false],
}

const notifyEventEntries = NOTIFY_EVENT_IDS.flatMap((event) =>
  NOTIFY_CHANNEL_IDS.map((channel, index) =>
    boolEntry({
      key: `web.notifications.event.${event}.${channel}`,
      fallback: NOTIFY_DEFAULTS[event][index] ?? false,
    }),
  ),
)

const EXPERIMENTAL_DEFAULTS: ReadonlyArray<readonly [string, boolean]> = [
  ['parallelToolCalls', true],
  ['speculativeClassifier', false],
  ['autoCompact', true],
  ['bornInCloud', false],
  ['webTerminal', true],
  ['planModeDefault', false],
]

export const WEB_ONLY_SETTING_ENTRIES = [
  ...EXPERIMENTAL_DEFAULTS.map(([name, fallback]) =>
    boolEntry({ key: `web.experimental.${name}`, fallback }),
  ),
  webEntry({ key: 'web.appearance.theme', schema: z.enum(ETheme), fallback: ETheme.Dark }),
  webEntry({
    key: 'web.appearance.fileIcons',
    schema: z.enum(EFileIconStyle),
    fallback: EFileIconStyle.Monochrome,
  }),
  boolEntry({ key: 'web.notifications.channel.push', fallback: true }),
  boolEntry({ key: 'web.notifications.channel.email', fallback: true }),
  boolEntry({ key: 'web.notifications.channel.slack', fallback: false }),
  ...notifyEventEntries,
  boolEntry({ key: 'web.notifications.quietHours', fallback: true }),
  webEntry({
    key: 'web.notifications.quietFrom',
    schema: z.string().regex(QUIET_HOUR_PATTERN),
    fallback: '22:00',
  }),
  webEntry({
    key: 'web.notifications.quietTo',
    schema: z.string().regex(QUIET_HOUR_PATTERN),
    fallback: '07:00',
  }),
  webEntry({ key: 'web.notifications.timezone', schema: z.string(), fallback: '' }),
  webEntry({ key: 'web.routine.timezone', schema: z.string(), fallback: '' }),
  webEntry({
    key: FACTORY_MERGE_POLICY_SETTING,
    schema: z.enum(EMergePolicy),
    fallback: EMergePolicy.Manual,
  }),
  webEntry({
    key: 'speech.voice',
    schema: z.enum(ESpeechVoice),
    fallback: DEFAULT_SPEECH_VOICE,
  }),
  webEntry({
    key: 'speech.rate',
    schema: z.enum(ESpeechRate),
    fallback: DEFAULT_SPEECH_RATE_SETTING,
  }),
]
