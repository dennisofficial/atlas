import { MERMAID_CHART_CSS, mermaidChartThemeVariables } from '#lib/mermaid-charts'
import { mermaidPaletteOf, mermaidSchemeVariables } from '#lib/mermaid-scheme'

import type { EColorScheme } from '../../tokens'

const THEME_CSS = `
.node rect, .node polygon, .node circle, .node ellipse, .node path, .cluster rect, .statediagram-cluster rect, .statediagram-state rect.divider { fill: var(--card) !important; stroke: var(--border) !important; }
.node circle.state-start, .node .fork-join, .statediagram .outer-path > g > path { fill: var(--muted-foreground) !important; stroke: var(--muted-foreground) !important; }
.nodeLabel, .nodeLabel p, .label, .label text, .edgeLabel, .edgeLabel p, text, text.actor > tspan, .noteText > tspan { fill: var(--foreground) !important; color: var(--foreground) !important; }
.edgeLabel, .edgeLabel p, .edgeLabel rect, .labelBkg { background-color: var(--card) !important; fill: var(--card) !important; }
rect.actor, rect.note, .labelBox { fill: var(--card) !important; stroke: var(--border) !important; }
.actor-line { stroke: var(--border) !important; }
.flowchart-link, .edgePath path, path.transition, .messageLine0, .messageLine1 { stroke: var(--muted-foreground) !important; }
.arrowheadPath, marker path { fill: var(--muted-foreground) !important; stroke: var(--muted-foreground) !important; }
marker.zeroOrOne circle, marker.zeroOrMore circle { fill: var(--card) !important; }
`

export const mermaidOptionsOf = (scheme: EColorScheme) => ({
  config: {
    theme: 'base',
    fontFamily: 'var(--font-sans)',
    themeCSS: `${THEME_CSS}${MERMAID_CHART_CSS}`,
    themeVariables: {
      ...mermaidSchemeVariables(mermaidPaletteOf(scheme)),
      ...mermaidChartThemeVariables,
    },
  },
})
