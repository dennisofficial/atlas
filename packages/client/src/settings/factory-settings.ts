import { EMergePolicy, FACTORY_MERGE_POLICY_SETTING } from '@dltech/atlas-core'
import { resolveCloudSetting } from '@dltech/atlas-wire/web'
import { z } from 'zod'

import type { ISettingChanges, ISettingValues } from './setting-values'

export type IFactorySettings = { mergePolicy: EMergePolicy }

export const factorySettingsFrom = (values: ISettingValues): IFactorySettings => ({
  mergePolicy: resolveCloudSetting({
    values,
    key: FACTORY_MERGE_POLICY_SETTING,
    schema: z.enum(EMergePolicy),
  }),
})

export const factorySettingsChanges = (args: {
  saved: IFactorySettings
  draft: IFactorySettings
}): ISettingChanges =>
  args.saved.mergePolicy === args.draft.mergePolicy
    ? {}
    : { [FACTORY_MERGE_POLICY_SETTING]: args.draft.mergePolicy }
