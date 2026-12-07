import { EColorScheme, semantic } from '../tokens/semantic'

export interface IMermaidPalette {
  dark: boolean
  background: string
  card: string
  border: string
  foreground: string
  mutedForeground: string
}

export const mermaidPaletteOf = (scheme: EColorScheme): IMermaidPalette => {
  const theme = semantic[scheme]
  return {
    dark: scheme === EColorScheme.Dark,
    background: theme.background,
    card: theme.card,
    border: theme.border,
    foreground: theme.foreground,
    mutedForeground: theme.mutedForeground,
  }
}

export const mermaidSchemeVariables = (palette: IMermaidPalette) => ({
  darkMode: palette.dark,
  background: palette.background,
  mainBkg: palette.card,
  primaryColor: palette.card,
  secondaryColor: palette.card,
  tertiaryColor: palette.background,
  primaryBorderColor: palette.border,
  secondaryBorderColor: palette.border,
  tertiaryBorderColor: palette.border,
  nodeBorder: palette.border,
  clusterBkg: palette.card,
  clusterBorder: palette.border,
  primaryTextColor: palette.foreground,
  secondaryTextColor: palette.foreground,
  tertiaryTextColor: palette.foreground,
  textColor: palette.foreground,
  titleColor: palette.foreground,
  lineColor: palette.mutedForeground,
  edgeLabelBackground: palette.card,
  noteBkgColor: palette.card,
  noteBorderColor: palette.border,
  noteTextColor: palette.foreground,
})
