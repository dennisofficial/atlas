import { describe, expect, it } from 'bun:test'

import { mermaidPaletteOf, mermaidSchemeVariables } from '../mermaid-scheme'
import { EColorScheme, semantic } from '../../tokens'

describe('mermaid scheme variables', () => {
  it('builds the palette from the scheme tokens as plain colours mermaid can derive from', () => {
    const palette = mermaidPaletteOf(EColorScheme.Dark)

    expect(palette.dark).toBe(true)
    expect(palette.card).toBe(semantic[EColorScheme.Dark].card)
    for (const color of [palette.background, palette.card, palette.border, palette.foreground]) {
      expect(color).toMatch(/^#[0-9a-f]{6}$/i)
    }
  })

  it('points the base defaults at the palette', () => {
    const palette = mermaidPaletteOf(EColorScheme.Light)
    const variables = mermaidSchemeVariables(palette)

    expect(variables.darkMode).toBe(false)
    expect(variables.mainBkg).toBe(palette.card)
    expect(variables.lineColor).toBe(palette.mutedForeground)
    expect(variables.textColor).toBe(palette.foreground)
  })
})
