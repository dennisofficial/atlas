import { describe, expect, it } from 'bun:test'

import { mermaidOptions } from '../internal/mermaid-theme'

const selectorsDeclaring = (declaration: string): string[] =>
  mermaidOptions.config.themeCSS
    .split('\n')
    .filter((rule) => rule.includes(declaration))
    .flatMap((rule) => (rule.split('{')[0] ?? '').split(','))
    .map((selector) => selector.trim())

describe('mermaid theme', () => {
  it('paints the paragraph inside a state transition label with the card surface', () => {
    expect(selectorsDeclaring('background-color: var(--card)')).toContain('.edgeLabel p')
  })

  it('paints sequence actors and notes with the card surface', () => {
    const cardFills = selectorsDeclaring('fill: var(--card)')

    expect(cardFills).toContain('rect.actor')
    expect(cardFills).toContain('rect.note')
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
