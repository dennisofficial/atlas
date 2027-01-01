import { clipText, type IKpiView } from '@dltech/atlas-core'

export interface IKpiRow {
  label: string
  value: string
  trend: string
  change: string
  target: string
}

const BLOCKS = '▁▂▃▄▅▆▇█'
const TREND_BLOCKS = 12
const GAP = '  '
const MIN_LABEL = 12

export const trendBlocksOf = (trend: readonly number[]): string =>
  trend
    .slice(-TREND_BLOCKS)
    .map((height) => BLOCKS.charAt(Math.round(height * (BLOCKS.length - 1))))
    .join('')

const widest = (cells: readonly string[]): number =>
  Math.max(0, ...cells.map((cell) => cell.length))

const columnOf = (cells: readonly string[]): string[] => {
  const width = widest(cells)
  if (width === 0) return cells.map(() => '')
  return cells.map((cell) => `${GAP}${cell.padEnd(width)}`)
}

export const kpiRowsOf = ({
  kpis,
  width,
}: {
  kpis: readonly IKpiView[]
  width: number
}): IKpiRow[] => {
  const valueWidth = widest(kpis.map((kpi) => `${kpi.value}${kpi.suffix}`))
  const values = kpis.map((kpi) => `${GAP}${`${kpi.value}${kpi.suffix}`.padStart(valueWidth)}`)
  const changes = columnOf(kpis.map((kpi) => kpi.change))
  let trends = columnOf(kpis.map((kpi) => trendBlocksOf(kpi.trend)))
  let targets = kpis.map((kpi) => (kpi.target === null ? '' : ` · ${kpi.target}`))

  const longestLabel = widest(kpis.map((kpi) => kpi.label))
  const roomForLabel = () =>
    width - widest(values) - widest(changes) - widest(trends) - widest(targets)
  const needed = Math.min(longestLabel, MIN_LABEL)
  if (roomForLabel() < needed) targets = kpis.map(() => '')
  if (roomForLabel() < needed) trends = kpis.map(() => '')
  const labelWidth = Math.max(1, Math.min(longestLabel, roomForLabel()))

  return kpis.map((kpi, index) => ({
    label: clipText({ text: kpi.label, limit: labelWidth }).padEnd(labelWidth),
    value: values[index] ?? '',
    trend: trends[index] ?? '',
    change: changes[index] ?? '',
    target: targets[index] ?? '',
  }))
}
