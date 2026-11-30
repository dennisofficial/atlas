import { EFileIconStyle, ETheme } from '@dltech/atlas-wire/web'

import {
  diffChanges,
  settingString,
  type ISettingChanges,
  type ISettingValues,
} from './setting-values'

export { EFileIconStyle, ETheme }

export type IAppearanceSettings = {
  theme: ETheme
  fileIcons: EFileIconStyle
}

export const THEMES: readonly ETheme[] = [ETheme.Dark, ETheme.Light, ETheme.System]

export const FILE_ICON_STYLES: readonly EFileIconStyle[] = [
  EFileIconStyle.Monochrome,
  EFileIconStyle.Color,
]

export const colorSchemeOf = (theme: ETheme): 'dark' | 'light' | 'unspecified' => {
  if (theme === ETheme.Dark) return 'dark'
  if (theme === ETheme.Light) return 'light'
  return 'unspecified'
}

const APPEARANCE_PREFIX = 'web.appearance.'

const isTheme = (value: string): value is ETheme => THEMES.some((theme) => theme === value)

const isFileIconStyle = (value: string): value is EFileIconStyle =>
  FILE_ICON_STYLES.some((style) => style === value)

export function appearanceFrom(values: ISettingValues): IAppearanceSettings {
  const theme = settingString({ values, key: `${APPEARANCE_PREFIX}theme` })
  const fileIcons = settingString({ values, key: `${APPEARANCE_PREFIX}fileIcons` })
  return {
    theme: isTheme(theme) ? theme : ETheme.Dark,
    fileIcons: isFileIconStyle(fileIcons) ? fileIcons : EFileIconStyle.Monochrome,
  }
}

const appearanceFlat = (settings: IAppearanceSettings) => ({
  [`${APPEARANCE_PREFIX}theme`]: settings.theme,
  [`${APPEARANCE_PREFIX}fileIcons`]: settings.fileIcons,
})

export function appearanceChanges(args: {
  saved: IAppearanceSettings
  draft: IAppearanceSettings
}): ISettingChanges {
  return diffChanges({ saved: appearanceFlat(args.saved), draft: appearanceFlat(args.draft) })
}
