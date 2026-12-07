import { z } from 'zod'

import { type ContextToneThresholds, contextToneThresholdsOf } from '../../models/context-tone'
import { ESettingId } from '../registry'
import type { SettingScalar } from './setting-codec'
import { resolveCloudSetting } from './settings-registry'

const thousandsSchema = z.number().int().min(0)

export const contextToneThresholdsOfSettings = (
  values: ReadonlyMap<string, SettingScalar>,
): ContextToneThresholds =>
  contextToneThresholdsOf({
    warnAtK: resolveCloudSetting({
      values,
      key: ESettingId.ContextWarnAt,
      schema: thousandsSchema,
    }),
    dangerAtK: resolveCloudSetting({
      values,
      key: ESettingId.ContextDangerAt,
      schema: thousandsSchema,
    }),
  })
