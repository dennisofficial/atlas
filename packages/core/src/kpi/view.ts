import { EKpiBetter, EKpiDirection, EKpiTone, type IKpiChange, kpiChangeOf } from './change'
import { formatKpiNumber } from './format'
import type { Kpi } from './schema'

export interface IKpiView {
  label: string
  value: string
  suffix: string
  change: string
  isGood: boolean | null
  target: string | null
  trend: number[]
  summary: string
}

const TREND_POINTS = 24
const FIRST_READING = 'first reading'

const DIRECTION_WORDS: Record<EKpiDirection, { arrow: string; spoken: string }> = {
  [EKpiDirection.Rising]: { arrow: '↑', spoken: 'up' },
  [EKpiDirection.Falling]: { arrow: '↓', spoken: 'down' },
  [EKpiDirection.Flat]: { arrow: '→', spoken: 'no change' },
}

const VERDICTS: Record<EKpiTone, { word: string; isGood: boolean | null }> = {
  [EKpiTone.Good]: { word: 'better', isGood: true },
  [EKpiTone.Bad]: { word: 'worse', isGood: false },
  [EKpiTone.Neutral]: { word: '', isGood: null },
}

const changeWordsOf = (change: IKpiChange | null) => {
  if (change === null) return { change: FIRST_READING, spoken: FIRST_READING, isGood: null }
  const { arrow, spoken } = DIRECTION_WORDS[change.direction]
  const { word, isGood } = VERDICTS[change.tone]
  if (change.direction === EKpiDirection.Flat)
    return { change: `${arrow} ${spoken}`, spoken, isGood }
  const amount = formatKpiNumber(Math.abs(change.delta))
  return { change: `${arrow} ${amount} ${word}`, spoken: `${spoken} ${amount}, ${word}`, isGood }
}

const suffixOf = (unit: string): string => {
  if (unit === '') return ''
  return unit.startsWith('%') ? unit : ` ${unit}`
}

const targetWordsOf = ({ target, better, unit }: Kpi) => {
  if (target === undefined) return null
  const amount = formatKpiNumber(target)
  const lower = better === EKpiBetter.Lower
  return {
    short: `target ${lower ? '≤' : '≥'} ${amount}`,
    spoken: `target at ${lower ? 'most' : 'least'} ${amount}${suffixOf(unit)}`,
  }
}

const trendOf = (values: readonly number[]): number[] => {
  if (values.length < 2) return []
  const recent = values.slice(-TREND_POINTS)
  const low = Math.min(...recent)
  const span = Math.max(...recent) - low
  return recent.map((value) => (span === 0 ? 0.5 : (value - low) / span))
}

export const kpiViewOf = (kpi: Kpi): IKpiView => {
  const values = kpi.points.map((point) => point.value)
  const value = formatKpiNumber(values.at(-1) ?? 0)
  const suffix = suffixOf(kpi.unit)
  const words = changeWordsOf(kpiChangeOf({ values, better: kpi.better }))
  const target = targetWordsOf(kpi)
  const spoken = [`${kpi.label}: ${value}${suffix}`, words.spoken, target?.spoken]
  return {
    label: kpi.label,
    value,
    suffix,
    change: words.change,
    isGood: words.isGood,
    target: target?.short ?? null,
    trend: trendOf(values),
    summary: spoken.filter((part) => part !== undefined).join(', '),
  }
}
