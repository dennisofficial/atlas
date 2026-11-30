import { EColorScheme, type SemanticTheme } from '@dltech/atlas-ui/tokens'

export type ISwitchColors = { track: { on: string; off: string }; thumb: string }

export const switchColorsOf = ({
  theme,
  scheme,
  value,
}: {
  theme: SemanticTheme
  scheme: EColorScheme
  value: boolean
}): ISwitchColors => {
  const dark = scheme === EColorScheme.Dark
  const thumbOn = dark ? theme.primaryForeground : theme.background
  const thumbOff = dark ? theme.foreground : theme.background
  return {
    track: { on: theme.primary, off: theme.input },
    thumb: value ? thumbOn : thumbOff,
  }
}
