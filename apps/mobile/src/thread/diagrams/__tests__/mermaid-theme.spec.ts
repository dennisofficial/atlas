import { describe, expect, it } from 'bun:test'

import { type IMermaidColors, mermaidColorsKeyOf, THEME_CSS, varsOf } from '../mermaid-theme'

const COLORS: IMermaidColors = {
  dark: true,
  background: '#252525',
  card: '#1b1b1b',
  border: '#363636',
  foreground: '#dcdcdc',
  mutedForeground: '#828282',
  nodeFill: '#ffffff14',
  nodeStroke: '#82828273',
  chart: ['#111111', '#222222', '#333333', '#444444', '#555555'],
}

describe('mermaid theme', () => {
  it('hands the chart tokens and the page background to the diagram as CSS variables', () => {
    const vars = varsOf({ colors: COLORS, font: 'Geist' }) as Record<string, string>

    expect(vars['--chart-1']).toBe('#111111')
    expect(vars['--chart-5']).toBe('#555555')
    expect(vars['--background']).toBe('#252525')
  })

  it('paints state diagram composites with the node fill instead of the light base theme', () => {
    const rule = THEME_CSS.split('\n').find((line) => line.includes('.statediagram-cluster rect'))

    expect(rule).toContain('fill: var(--node-fill)')
  })

  it('redraws when the scheme flips', () => {
    expect(mermaidColorsKeyOf({ ...COLORS, dark: false })).not.toBe(mermaidColorsKeyOf(COLORS))
  })

  it('redraws when a chart colour changes', () => {
    const relit = { ...COLORS, chart: ['#999999', ...COLORS.chart.slice(1)] }

    expect(mermaidColorsKeyOf(relit)).not.toBe(mermaidColorsKeyOf(COLORS))
  })
})
