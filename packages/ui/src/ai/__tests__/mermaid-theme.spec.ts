import { describe, expect, it } from 'bun:test'

import { mermaidOptionsOf } from '../internal/mermaid-theme'
import { EColorScheme, semantic } from '../../tokens'

const mermaidOptions = mermaidOptionsOf(EColorScheme.Dark)

const selectorsDeclaring = (declaration: string): string[] =>
  mermaidOptions.config.themeCSS
    .split('\n')
    .filter((rule) => rule.includes(declaration))
    .flatMap((rule) => (rule.split('{')[0] ?? '').split(','))
    .map((selector) => selector.trim())

describe('mermaid theme', () => {
  it('falls back to dark mermaid defaults in the dark scheme', () => {
    const { themeVariables } = mermaidOptionsOf(EColorScheme.Dark).config

    expect(themeVariables.darkMode).toBe(true)
    expect(themeVariables.background).toBe(semantic[EColorScheme.Dark].background)
    expect(themeVariables.primaryColor).toBe(semantic[EColorScheme.Dark].card)
  })

  it('falls back to light mermaid defaults in the light scheme', () => {
    const { themeVariables } = mermaidOptionsOf(EColorScheme.Light).config

    expect(themeVariables.darkMode).toBe(false)
    expect(themeVariables.primaryColor).toBe(semantic[EColorScheme.Light].card)
  })

  it('keeps the chart variables in both schemes', () => {
    for (const scheme of [EColorScheme.Dark, EColorScheme.Light]) {
      const { themeVariables } = mermaidOptionsOf(scheme).config
      expect(Object.entries(themeVariables)).toContainEqual(['pie1', 'var(--chart-2)'])
    }
  })
  it('paints the paragraph inside a state transition label with the card surface', () => {
    expect(selectorsDeclaring('background-color: var(--card)')).toContain('.edgeLabel p')
  })

  it('paints sequence actors and notes with the card surface', () => {
    const cardFills = selectorsDeclaring('fill: var(--card)')

    expect(cardFills).toContain('rect.actor')
    expect(cardFills).toContain('rect.note')
  })

  it('paints state diagram composites with the card surface instead of the light base theme', () => {
    const cardFills = selectorsDeclaring('fill: var(--card)')

    expect(cardFills).toContain('.statediagram-cluster rect')
    expect(cardFills).toContain('.statediagram-state rect.divider')
  })

  it('draws start, end and fork markers in the muted ink so they show on the card surface', () => {
    const mutedFills = selectorsDeclaring('fill: var(--muted-foreground)')

    expect(mutedFills).toContain('.node circle.state-start')
    expect(mutedFills).toContain('.node .fork-join')
    expect(mutedFills).toContain('.statediagram .outer-path > g > path')
  })

  it('strokes state transitions like flowchart links', () => {
    expect(selectorsDeclaring('stroke: var(--muted-foreground)')).toContain('path.transition')
  })

  it('hollows entity zero markers with the card surface instead of mermaid white', () => {
    expect(selectorsDeclaring('fill: var(--card)')).toContain('marker.zeroOrMore circle')
  })

  it('keeps sequence actor names readable on the card surface', () => {
    expect(selectorsDeclaring('fill: var(--foreground)')).toContain('text.actor > tspan')
  })

  it('draws xy charts on the surface with the chart tokens', () => {
    const { xyChart } = mermaidOptions.config.themeVariables

    expect(xyChart.backgroundColor).toBe('transparent')
    expect(xyChart.plotColorPalette.split(',')).toEqual([
      'var(--chart-2)',
      'var(--chart-4)',
      'var(--chart-3)',
      'var(--chart-5)',
      'var(--chart-1)',
    ])
  })

  it('colours every pie slice with a chart token', () => {
    const { themeVariables } = mermaidOptions.config
    const slices = Object.entries(themeVariables).filter(([key]) => /^pie\d+$/.test(key))

    expect(slices).toHaveLength(12)
    for (const [, color] of slices) expect(color).toMatch(/^var\(--chart-[1-5]\)$/)
  })

  it('mutes axis text and keeps pie percentages readable on their slice', () => {
    expect(selectorsDeclaring('fill: var(--muted-foreground)')).toContain('.left-axis text')
    expect(selectorsDeclaring('fill: var(--background)')).toContain('text.slice')
  })
})
