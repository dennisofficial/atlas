import {
  decodeSettingValue,
  resolveCloudSetting,
  sandboxTypeSchema,
  type ESandboxType,
  type SettingScalar,
} from '@dltech/atlas-core'

export const SESSION_SANDBOX_TYPE_KEY = 'sandbox.type'

const decodedValuesOf = (
  settings: ReadonlyMap<string, string>,
): ReadonlyMap<string, SettingScalar> =>
  new Map([...settings].map(([key, stored]) => [key, decodeSettingValue(stored)]))

export const sandboxTypeOfCreate = (args: {
  asked: ESandboxType | undefined
  settings: ReadonlyMap<string, string>
}): ESandboxType =>
  args.asked ??
  resolveCloudSetting({
    values: decodedValuesOf(args.settings),
    key: SESSION_SANDBOX_TYPE_KEY,
    schema: sandboxTypeSchema,
  })
