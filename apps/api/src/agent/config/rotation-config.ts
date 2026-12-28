import {
  ATLAS_SETTINGS,
  decodeSettingValue,
  ESettingId,
  ESettingKind,
  type RotationSettings,
  sessionThreadKindOf,
  type TokenThresholds,
  TOKENS_PER_SETTING_UNIT,
} from '@dltech/atlas-core'

export type RotationConfig = RotationSettings

export type RotationSessionRow = {
  spawnedBySessionId: string | null
  nested: boolean
  routineId: string | null
}

const rangeFallbackOf = (id: ESettingId): number => {
  const held = ATLAS_SETTINGS.find((definition) => definition.id === id)
  if (held === undefined || held.kind !== ESettingKind.Range) {
    throw new Error(`the registry no longer holds ${id} as a range to read its fallback`)
  }
  return held.fallback
}

const toggleFallbackOf = (id: ESettingId): boolean => {
  const held = ATLAS_SETTINGS.find((definition) => definition.id === id)
  if (held === undefined || held.kind !== ESettingKind.Toggle) {
    throw new Error(`the registry no longer holds ${id} as a toggle to read its fallback`)
  }
  return held.fallback
}

const toggleSettingOf = (args: {
  settings: ReadonlyMap<string, string>
  id: ESettingId
}): boolean => {
  const stored = args.settings.get(args.id)
  const decoded = stored === undefined ? undefined : decodeSettingValue(stored)
  return typeof decoded === 'boolean' ? decoded : toggleFallbackOf(args.id)
}

const rangeSettingOf = (args: {
  settings: ReadonlyMap<string, string>
  id: ESettingId
}): number => {
  const stored = args.settings.get(args.id)
  const decoded = stored === undefined ? undefined : decodeSettingValue(stored)
  return typeof decoded === 'number' && Number.isFinite(decoded)
    ? decoded
    : rangeFallbackOf(args.id)
}

const thresholdsOf = (args: {
  settings: ReadonlyMap<string, string>
  nudgeId: ESettingId
  rotateId: ESettingId
}): TokenThresholds => ({
  nudgeAtTokens:
    rangeSettingOf({ settings: args.settings, id: args.nudgeId }) * TOKENS_PER_SETTING_UNIT,
  rotateAtTokens:
    rangeSettingOf({ settings: args.settings, id: args.rotateId }) * TOKENS_PER_SETTING_UNIT,
})

export function rotationConfigOf(args: {
  settings: ReadonlyMap<string, string>
  session: RotationSessionRow
}): RotationConfig {
  const { settings } = args
  return {
    autoRotateAtPercent: rangeSettingOf({ settings, id: ESettingId.AutoRotate }),
    autoRotateEnabled: toggleSettingOf({ settings, id: ESettingId.AutoRotateEnabled }),
    summary: {
      enabled: toggleSettingOf({ settings, id: ESettingId.AutoSummary }),
      atTokens: rangeSettingOf({ settings, id: ESettingId.SummaryAt }) * TOKENS_PER_SETTING_UNIT,
    },
    sessionKind: sessionThreadKindOf(args.session),
    subAgent: thresholdsOf({
      settings,
      nudgeId: ESettingId.SubAgentNudgeAt,
      rotateId: ESettingId.SubAgentRotateAt,
    }),
    teammate: thresholdsOf({
      settings,
      nudgeId: ESettingId.TeammateNudgeAt,
      rotateId: ESettingId.TeammateRotateAt,
    }),
    main: thresholdsOf({
      settings,
      nudgeId: ESettingId.MainNudgeAt,
      rotateId: ESettingId.MainRotateAt,
    }),
  }
}
