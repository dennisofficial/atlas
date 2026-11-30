import {
  EFileIconStyle,
  ETheme,
  FILE_ICON_STYLES,
  THEMES,
  appearanceChanges,
  appearanceFrom,
  type IAppearanceSettings,
} from '@dltech/atlas-client/settings'

import { ChoiceRow } from '../../../settings/choice-row'
import { Section } from '../../../settings/settings-parts'
import { SettingsScroll } from '../../../settings/settings-scroll'
import { useSettings } from '../../../settings/settings-provider'

const THEME_LABELS: Readonly<Record<ETheme, string>> = {
  [ETheme.Dark]: 'Dark',
  [ETheme.Light]: 'Light',
  [ETheme.System]: 'System',
}

const FILE_ICON_LABELS: Readonly<Record<EFileIconStyle, string>> = {
  [EFileIconStyle.Monochrome]: 'Monochrome',
  [EFileIconStyle.Color]: 'Colour',
}

const FILE_ICON_OPTIONS = FILE_ICON_STYLES.map((style) => ({
  value: style,
  label: FILE_ICON_LABELS[style],
}))

const THEME_OPTIONS = THEMES.map((theme) => ({ value: theme, label: THEME_LABELS[theme] }))

export default function AppearanceScreen() {
  const settings = useSettings()
  const appearance = appearanceFrom(settings.values)

  const save = (next: IAppearanceSettings) => {
    void settings.save(appearanceChanges({ saved: appearance, draft: next })).catch(() => undefined)
  }

  const handleTheme = (theme: ETheme) => save({ ...appearance, theme })
  const handleFileIcons = (fileIcons: EFileIconStyle) => save({ ...appearance, fileIcons })

  return (
    <SettingsScroll>
      <Section title="Theme" description="Choose the palette used across the app.">
        <ChoiceRow
          label="Theme"
          value={appearance.theme}
          options={THEME_OPTIONS}
          onChange={handleTheme}
        />
      </Section>
      <Section title="Display" description="How file trees render.">
        <ChoiceRow
          label="File icons"
          detail="Icons in file trees. Colour uses each file type's brand colour."
          value={appearance.fileIcons}
          options={FILE_ICON_OPTIONS}
          onChange={handleFileIcons}
        />
      </Section>
    </SettingsScroll>
  )
}
