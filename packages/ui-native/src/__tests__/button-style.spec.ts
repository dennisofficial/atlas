import { describe, expect, test } from 'bun:test'

import { EColorScheme, semantic } from '@dltech/atlas-ui/tokens'

import { EButtonSize, EButtonVariant, buttonBoxOf, buttonColorsOf } from '../button-style'

const theme = semantic[EColorScheme.Light]

describe('buttonBoxOf under a font scale', () => {
  test('a button keeps its height at the default text size', () => {
    expect(buttonBoxOf(EButtonSize.Sm).height).toBe(32)
    expect(buttonBoxOf(EButtonSize.Default, 1).height).toBe(36)
    expect(buttonBoxOf(EButtonSize.Lg, 1).height).toBe(44)
  })

  test('a labelled button grows so large text is not clipped', () => {
    expect(buttonBoxOf(EButtonSize.Default, 2).height).toBe(52)
    expect(buttonBoxOf(EButtonSize.Sm, 2).height).toBe(52)
  })

  test('an icon button keeps its square', () => {
    expect(buttonBoxOf(EButtonSize.Icon, 2)).toMatchObject({ height: 36, width: 36 })
  })

  test('a wrapping button grows with its label instead of holding a height', () => {
    const box = buttonBoxOf(EButtonSize.Lg, 1, true)
    expect(box).toMatchObject({ minHeight: 44, paddingVertical: 8, paddingHorizontal: 16 })
    expect(box).not.toHaveProperty('height')
    expect(buttonBoxOf(EButtonSize.Lg, 1)).not.toHaveProperty('paddingVertical')
  })
})

describe('buttonColorsOf when disabled', () => {
  test('a filled variant turns to the muted fill with a muted label', () => {
    for (const variant of [
      EButtonVariant.Default,
      EButtonVariant.Secondary,
      EButtonVariant.Destructive,
    ]) {
      expect(
        buttonColorsOf({ variant, theme, dark: false, pressed: false, disabled: true }),
      ).toEqual({
        background: theme.muted,
        foreground: theme.mutedForeground,
        border: 'transparent',
      })
    }
  })

  test('an unfilled variant keeps its surface and only mutes the label', () => {
    const enabled = buttonColorsOf({
      variant: EButtonVariant.Outline,
      theme,
      dark: false,
      pressed: false,
    })
    const disabled = buttonColorsOf({
      variant: EButtonVariant.Outline,
      theme,
      dark: false,
      pressed: true,
      disabled: true,
    })
    expect(disabled).toEqual({ ...enabled, foreground: theme.mutedForeground })
  })

  test('an enabled button keeps its variant colours', () => {
    expect(
      buttonColorsOf({ variant: EButtonVariant.Default, theme, dark: false, pressed: false }),
    ).toEqual({
      background: theme.primary,
      foreground: theme.primaryForeground,
      border: 'transparent',
    })
  })
})
