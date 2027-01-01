export interface IKpiCardItem {
  label: string
  value: string
  suffix: string
  change: string
  delta?: string
  isGood: boolean | null
  target: string | null
  trend: readonly number[]
  summary: string
}

export type KpiFenceReading = { kpis: readonly IKpiCardItem[] } | { pending: number }

export type ReadKpiFence = (args: { source: string; closed: boolean }) => KpiFenceReading | null

const KPI_LANGUAGE = 'kpi'

export const kpiReadingOf = ({
  block,
  read,
  streaming,
}: {
  block: { language?: string; value: string; closed: boolean }
  read: ReadKpiFence | undefined
  streaming: boolean
}): KpiFenceReading | null => {
  if (read === undefined || block.language?.toLowerCase() !== KPI_LANGUAGE) return null
  return read({ source: block.value, closed: block.closed || !streaming })
}
