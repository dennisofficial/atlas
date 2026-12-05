const CHART_COLOR_ORDER = [2, 4, 3, 5, 1]
const PIE_SLICE_COUNT = 12

const chartColor = (index: number): string =>
  `var(--chart-${CHART_COLOR_ORDER[index % CHART_COLOR_ORDER.length]})`

const chartPalette = CHART_COLOR_ORDER.map((_, index) => chartColor(index))

const pieSlices = Object.fromEntries(
  Array.from({ length: PIE_SLICE_COUNT }, (_, index) => [`pie${index + 1}`, chartColor(index)]),
)

export const mermaidChartThemeVariables = {
  ...pieSlices,
  pieOpacity: '1',
  pieStrokeColor: 'var(--card)',
  pieStrokeWidth: '2px',
  pieOuterStrokeColor: 'transparent',
  pieOuterStrokeWidth: '0px',
  pieTitleTextColor: 'var(--foreground)',
  pieTitleTextSize: '18px',
  pieSectionTextColor: 'var(--background)',
  pieSectionTextSize: '14px',
  pieLegendTextColor: 'var(--foreground)',
  pieLegendTextSize: '14px',
  xyChart: {
    backgroundColor: 'transparent',
    titleColor: 'var(--foreground)',
    dataLabelColor: 'var(--foreground)',
    legendTextColor: 'var(--muted-foreground)',
    xAxisTitleColor: 'var(--muted-foreground)',
    xAxisLabelColor: 'var(--muted-foreground)',
    xAxisTickColor: 'var(--border)',
    xAxisLineColor: 'var(--border)',
    yAxisTitleColor: 'var(--muted-foreground)',
    yAxisLabelColor: 'var(--muted-foreground)',
    yAxisTickColor: 'var(--border)',
    yAxisLineColor: 'var(--border)',
    plotColorPalette: chartPalette.join(','),
  },
}

export const MERMAID_CHART_CSS = `
.left-axis text, .bottom-axis text, .top-axis text, .legend .label text { fill: var(--muted-foreground) !important; }
text.slice { fill: var(--background) !important; }
`
