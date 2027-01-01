import { MAX_KPIS, parseKpiBlock } from './schema'
import { type IKpiView, kpiViewOf } from './view'

export const KPI_FENCE_LANGUAGE = 'kpi'

export type KpiFence = { kpis: IKpiView[] } | { pending: number }

export const isKpiLanguage = (language: string | undefined): boolean =>
  language?.toLowerCase() === KPI_FENCE_LANGUAGE

const isCompleteJson = (source: string): boolean => {
  try {
    JSON.parse(source)
    return true
  } catch {
    return false
  }
}

const mayStillBecomeValid = (source: string): boolean =>
  /^\s*([[{]|$)/.test(source) && !isCompleteJson(source)

const kpiCountOf = (partial: string): number => {
  const labels = partial.match(/"label"\s*:/g)?.length ?? 0
  return Math.min(MAX_KPIS, Math.max(1, labels))
}

export const kpiFenceOf = ({
  source,
  closed,
}: {
  source: string
  closed: boolean
}): KpiFence | null => {
  const kpis = parseKpiBlock(source)
  if (kpis !== null) return { kpis: kpis.map(kpiViewOf) }
  if (closed || !mayStillBecomeValid(source)) return null
  return { pending: kpiCountOf(source) }
}
