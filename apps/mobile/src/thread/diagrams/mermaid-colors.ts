import { withAlpha } from '@dltech/atlas-ui-native'
import type { SemanticTheme } from '@dltech/atlas-ui/tokens'

import type { IMermaidColors } from './mermaid-theme'

export const mermaidColorsOf = ({
  theme,
  dark,
}: {
  theme: SemanticTheme
  dark: boolean
}): IMermaidColors => ({
  dark,
  background: theme.background,
  card: theme.card,
  border: theme.border,
  foreground: theme.foreground,
  mutedForeground: theme.mutedForeground,
  nodeFill: dark ? withAlpha({ color: theme.foreground, alpha: 0.08 }) : theme.card,
  nodeStroke: dark ? withAlpha({ color: theme.mutedForeground, alpha: 0.45 }) : theme.border,
  chart: [theme.chart1, theme.chart2, theme.chart3, theme.chart4, theme.chart5],
})
