import { EColorScheme, semantic, type SemanticToken } from '@dltech/atlas-ui/tokens'

export type CssVars = {
  theme: Record<string, string>
  light: Record<string, string>
  dark: Record<string, string>
}

const toKebab = (name: string): string =>
  name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`).replace(/([a-z])(\d)/g, '$1-$2')

const themeOf = (names: readonly string[]): Record<string, string> =>
  Object.fromEntries(names.map((name) => [`--color-${toKebab(name)}`, `var(--${toKebab(name)})`]))

const valuesOf = (args: {
  names: readonly string[]
  scheme: EColorScheme
}): Record<string, string> =>
  Object.fromEntries(
    args.names.map((name) => [toKebab(name), semantic[args.scheme][name as SemanticToken]]),
  )

const built = (names: readonly string[]): CssVars => ({
  theme: themeOf(names),
  light: valuesOf({ names, scheme: EColorScheme.Light }),
  dark: valuesOf({ names, scheme: EColorScheme.Dark }),
})

export const EXTRA_TOKENS = [
  'diffAdd',
  'diffAddForeground',
  'diffRemove',
  'diffRemoveForeground',
  'diffWord',
  'diffBand',
  'diffGutter',
  'syntaxKeyword',
  'syntaxString',
  'syntaxComment',
  'syntaxFunction',
  'syntaxType',
  'syntaxConstant',
  'syntaxPunctuation',
] as const

export const componentCssVars = built(EXTRA_TOKENS)

export const fullCssVars = built(Object.keys(semantic[EColorScheme.Dark]))
