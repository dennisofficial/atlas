import { describe, expect, test } from 'bun:test'

import { EColorScheme, semantic } from '@dltech/atlas-ui/tokens'

import { switchColorsOf } from '../switch-colors'

describe('switchColorsOf', () => {
  test('uses the primary track when on and the input track when off', () => {
    const theme = semantic[EColorScheme.Dark]
    const on = switchColorsOf({ theme, scheme: EColorScheme.Dark, value: true })
    expect(on.track).toEqual({ on: theme.primary, off: theme.input })
  })

  test('puts a primary-foreground thumb on the on track and a foreground thumb on the off track in dark', () => {
    const theme = semantic[EColorScheme.Dark]
    expect(switchColorsOf({ theme, scheme: EColorScheme.Dark, value: true }).thumb).toBe(
      theme.primaryForeground,
    )
    expect(switchColorsOf({ theme, scheme: EColorScheme.Dark, value: false }).thumb).toBe(
      theme.foreground,
    )
  })

  test('keeps a background thumb in light for both states', () => {
    const theme = semantic[EColorScheme.Light]
    expect(switchColorsOf({ theme, scheme: EColorScheme.Light, value: true }).thumb).toBe(
      theme.background,
    )
    expect(switchColorsOf({ theme, scheme: EColorScheme.Light, value: false }).thumb).toBe(
      theme.background,
    )
  })
})
