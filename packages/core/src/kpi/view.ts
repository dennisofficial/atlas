import { EKpiBetter, EKpiDirection, EKpiTone, type IKpiChange, kpiChangeOf } from './change'
import { formatKpiNumber } from './format'
import type { Kpi } from './schema'

export interface IKpiView {
  label: string
  value: string
  suffix: string
  change: string
  delta: string
  isGood: boolean | null
  target: string | null
  trend: number[]
  summary: string
}

const TREND_POINTS = 24
const FIRST_READING = 'first reading'
const NO_READING = 'no reading yet'
const NO_VALUE = '—'
const MINUS = '−'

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
  if (change === null)
    return { change: FIRST_READING, delta: FIRST_READING, spoken: FIRST_READING, isGood: null }
  const { arrow, spoken } = DIRECTION_WORDS[change.direction]
  const { word, isGood } = VERDICTS[change.tone]
  if (change.direction === EKpiDirection.Flat)
    return { change: `${arrow} ${spoken}`, delta: '0', spoken, isGood }
  const amount = formatKpiNumber(Math.abs(change.delta))
  const sign = change.direction === EKpiDirection.Falling ? MINUS : '+'
  return {
    change: `${arrow} ${amount} ${word}`,
    delta: `${sign}${amount}`,
    spoken: `${spoken} ${amount}, ${word}`,
    isGood,
  }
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

const readingOf = ({ points, better, unit }: Kpi) => {
  const values = points.map((point) => point.value)
  const last = values.at(-1)
  if (last === undefined) {
    const missing = { change: NO_READING, delta: NO_READING, spoken: NO_READING, isGood: null }
    return { value: NO_VALUE, suffix: '', ...missing }
  }
  return {
    value: formatKpiNumber(last),
    suffix: suffixOf(unit),
    ...changeWordsOf(kpiChangeOf({ values, better })),
  }
}

const spokenValueOf = ({
  label,
  reading,
}: {
  label: string
  reading: ReturnType<typeof readingOf>
}) =>
  reading.value === NO_VALUE
    ? [`${label}: ${reading.spoken}`]
    : [`${label}: ${reading.value}${reading.suffix}`, reading.spoken]

export const kpiViewOf = (kpi: Kpi): IKpiView => {
  const reading = readingOf(kpi)
  const target = targetWordsOf(kpi)
  const spoken = [...spokenValueOf({ label: kpi.label, reading }), target?.spoken]
  return {
    label: kpi.label,
    value: reading.value,
    suffix: reading.suffix,
    change: reading.change,
    delta: reading.delta,
    isGood: reading.isGood,
    target: target?.short ?? null,
    trend: trendOf(kpi.points.map((point) => point.value)),
    summary: spoken.filter((part) => part !== undefined).join(', '),
  }
}
