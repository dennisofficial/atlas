import { z } from 'zod'

import { CLIENT_SETTING_ENTRIES } from './client-settings'
import type { SettingScalar } from './setting-codec'
import { HARNESS_SETTING_ENTRIES, HARNESS_SETTING_PREFIXES } from './harness-settings'
import type { CloudSettingEntry, SettingValidation } from './setting-entry'
import { entryFor, validateAgainst } from './setting-entry'
import { WEB_ONLY_SETTING_ENTRIES } from './web-only-settings'

export { ESettingConsumer } from './setting-entry'
export type {
  CloudSettingEntry,
  CloudSettingPrefixEntry,
  SettingValidation,
} from './setting-entry'
export * from './setting-enums'

export const CLOUD_SETTING_REGISTRY: ReadonlyMap<string, CloudSettingEntry> = new Map([
  ...HARNESS_SETTING_ENTRIES,
  ...WEB_ONLY_SETTING_ENTRIES,
  ...CLIENT_SETTING_ENTRIES,
])

export const PROJECT_SETTING_REGISTRY: ReadonlyMap<string, CloudSettingEntry> = new Map([
  ...HARNESS_SETTING_ENTRIES,
])

const RETIRED_SETTING_KEYS: ReadonlySet<string> = new Set(['quality.enabled'])
const RETIRED_SETTING_PREFIXES: readonly string[] = ['quality.policies.']

export const isRetiredSettingKey = (key: string): boolean =>
  RETIRED_SETTING_KEYS.has(key) || RETIRED_SETTING_PREFIXES.some((prefix) => key.startsWith(prefix))

export const isProjectSettingKey = (key: string): boolean =>
  isRetiredSettingKey(key) ||
  entryFor({
    registry: PROJECT_SETTING_REGISTRY,
    prefixes: HARNESS_SETTING_PREFIXES,
    key,
  }) !== undefined

export const resolveCloudSetting = <TValue extends SettingScalar>(args: {
  values: ReadonlyMap<string, SettingScalar>
  key: string
  schema: z.ZodType<TValue>
}): TValue => {
  const entry = entryFor({
    registry: CLOUD_SETTING_REGISTRY,
    prefixes: HARNESS_SETTING_PREFIXES,
    key: args.key,
  })
  if (entry === undefined) throw new Error(`setting ${args.key} is not in the registry`)
  const stored = args.schema.safeParse(args.values.get(args.key))
  if (stored.success) return stored.data
  return args.schema.parse(entry.fallback)
}

export const validateCloudSetting = (args: { key: string; stored: string }): SettingValidation =>
  validateAgainst({
    registry: CLOUD_SETTING_REGISTRY,
    prefixes: HARNESS_SETTING_PREFIXES,
    ...args,
    unknownKeyIsOk: true,
  })

export const validateProjectSetting = (args: { key: string; stored: string }): SettingValidation =>
  isRetiredSettingKey(args.key)
    ? { ok: true }
    : validateAgainst({
        registry: PROJECT_SETTING_REGISTRY,
        prefixes: HARNESS_SETTING_PREFIXES,
        ...args,
        unknownKeyIsOk: false,
      })
