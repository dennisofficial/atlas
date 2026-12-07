import { MERMAID_CHART_CSS } from '@dltech/atlas-ui/lib/mermaid-charts'
import type { CSSProperties } from 'react'

export interface IMermaidColors {
  dark: boolean
  background: string
  card: string
  border: string
  foreground: string
  mutedForeground: string
  nodeFill: string
  nodeStroke: string
  chart: string[]
}

export const THEME_CSS = `
.node rect, .node polygon, .node circle, .node ellipse, .node path, .cluster rect, .statediagram-cluster rect, .statediagram-state rect.divider { fill: var(--node-fill) !important; stroke: var(--node-stroke) !important; }
.node circle.state-start, .node .fork-join, .statediagram .outer-path > g > path { fill: var(--muted-foreground) !important; stroke: var(--muted-foreground) !important; }
.nodeLabel, .nodeLabel p, .label, .label text, .edgeLabel, .edgeLabel p, text, text.actor > tspan, .noteText > tspan { fill: var(--foreground) !important; color: var(--foreground) !important; }
.edgeLabel, .edgeLabel p, .edgeLabel rect, .labelBkg { background-color: var(--card) !important; fill: var(--card) !important; }
rect.actor, rect.note, .labelBox { fill: var(--node-fill) !important; stroke: var(--node-stroke) !important; }
.actor-line { stroke: var(--node-stroke) !important; }
.flowchart-link, .edgePath path, path.transition, .messageLine0, .messageLine1 { stroke: var(--muted-foreground) !important; }
.arrowheadPath, marker path { fill: var(--muted-foreground) !important; stroke: var(--muted-foreground) !important; }
marker.zeroOrOne circle, marker.zeroOrMore circle { fill: var(--card) !important; }
${MERMAID_CHART_CSS}`

export const mermaidColorsKeyOf = (colors: IMermaidColors): string =>
  [
    colors.dark ? 'dark' : 'light',
    colors.background,
    colors.card,
    colors.border,
    colors.foreground,
    colors.mutedForeground,
    colors.nodeFill,
    colors.nodeStroke,
    ...colors.chart,
  ].join('|')

export const varsOf = ({ colors, font }: { colors: IMermaidColors; font: string }): CSSProperties =>
  ({
    ...Object.fromEntries(colors.chart.map((color, index) => [`--chart-${index + 1}`, color])),
    '--background': colors.background,
    '--card': colors.card,
    '--border': colors.border,
    '--foreground': colors.foreground,
    '--muted-foreground': colors.mutedForeground,
    '--node-fill': colors.nodeFill,
    '--node-stroke': colors.nodeStroke,
    '--font-sans': font,
  }) as CSSProperties

export const hintStyle = (colors: IMermaidColors): CSSProperties => ({
  position: 'absolute',
  bottom: 16,
  margin: 0,
  color: colors.mutedForeground,
  fontFamily: 'inherit',
  fontSize: 12,
  textAlign: 'center',
  width: '100%',
})
