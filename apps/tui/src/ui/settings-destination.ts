import { EDefinitionOrigin } from '@dltech/atlas-core'

import { isOverriddenSetting, type SettingsRow } from './settings-model'

export const READ_ONLY = 'read only'

export type Destination = {
  origin: string
  status: string
}

export const definitionOriginName = (origin: EDefinitionOrigin): string => {
  if (origin === EDefinitionOrigin.Project) return 'repository'
  if (origin === EDefinitionOrigin.User) return 'global user'
  return 'built-in'
}

export function destinationOf(args: {
  setting: SettingsRow | undefined
  fallback: string
}): Destination {
  const { setting, fallback } = args
  if (setting !== undefined && isOverriddenSetting(setting)) {
    return { origin: READ_ONLY, status: `overridden   ${READ_ONLY}` }
  }
  return { origin: fallback, status: `edits write to ${fallback}` }
}
