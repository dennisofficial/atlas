import { describe, expect, it } from 'bun:test'

import { EFileIconStyle, ETheme } from '@dltech/atlas-wire/web'

import { appearanceChanges, appearanceFrom, colorSchemeOf } from '../appearance'

describe('appearanceFrom', () => {
  it('reads the dark palette when nothing is stored', () => {
    expect(appearanceFrom(new Map())).toEqual({
      theme: ETheme.Dark,
      fileIcons: EFileIconStyle.Monochrome,
    })
  })

  it('reads a stored palette and file icon style', () => {
    const values = new Map<string, string | number | boolean>([
      ['web.appearance.theme', ETheme.Light],
      ['web.appearance.fileIcons', EFileIconStyle.Color],
    ])
    expect(appearanceFrom(values)).toEqual({
      theme: ETheme.Light,
      fileIcons: EFileIconStyle.Color,
    })
  })

  it('falls back on a stored value outside the enum', () => {
    const values = new Map<string, string | number | boolean>([
      ['web.appearance.theme', 'sepia'],
      ['web.appearance.fileIcons', 'rainbow'],
    ])
    const settings = appearanceFrom(values)
    expect(settings.theme).toBe(ETheme.Dark)
    expect(settings.fileIcons).toBe(EFileIconStyle.Monochrome)
  })
})

describe('removed appearance keys', () => {
  it('ignores stored rows of keys the registry no longer lists', () => {
    const values = new Map<string, string | number | boolean>([
      ['web.appearance.density', 'compact'],
      ['web.appearance.codeFontSize', 14],
      ['web.appearance.showDiffStat', false],
      ['web.appearance.reduceMotion', true],
      ['web.appearance.fileIcons', EFileIconStyle.Color],
    ])
    const saved = appearanceFrom(values)
    expect(saved).toEqual({
      theme: ETheme.Dark,
      fileIcons: EFileIconStyle.Color,
    })
    expect(appearanceChanges({ saved, draft: saved })).toEqual({})
  })
})

describe('appearanceChanges', () => {
  it('writes only what changed', () => {
    const saved = appearanceFrom(new Map())
    expect(appearanceChanges({ saved, draft: { ...saved, theme: ETheme.System } })).toEqual({
      'web.appearance.theme': ETheme.System,
    })
  })

  it('writes the file icon style when changed', () => {
    const saved = appearanceFrom(new Map())
    expect(
      appearanceChanges({ saved, draft: { ...saved, fileIcons: EFileIconStyle.Color } }),
    ).toEqual({ 'web.appearance.fileIcons': EFileIconStyle.Color })
  })

  it('writes nothing when the draft matches', () => {
    const saved = appearanceFrom(new Map())
    expect(appearanceChanges({ saved, draft: saved })).toEqual({})
  })
})

describe('colorSchemeOf', () => {
  it('maps the theme to the scheme to apply', () => {
    expect(colorSchemeOf(ETheme.Dark)).toBe('dark')
    expect(colorSchemeOf(ETheme.Light)).toBe('light')
    expect(colorSchemeOf(ETheme.System)).toBe('unspecified')
  })
})
