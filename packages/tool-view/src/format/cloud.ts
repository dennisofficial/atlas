import { formatElapsed } from '../format-elapsed'
import { CLAUSES, EGather } from '../tools/kinds'
import type { ToolView } from '../view/types'

export type SentenceInput = Pick<ToolView, 'gather' | 'metric'>

export type ToolText = {
  line: string
  alone: string | undefined
  note: string
}

export const cloudTextOf = (view: ToolView): ToolText => ({
  line: view.target,
  alone: view.title === view.target ? undefined : view.title,
  note: view.note,
})

export const cloudElapsedOf = (view: ToolView): string | null =>
  view.elapsedMs === null ? null : formatElapsed(view.elapsedMs)

const COUNT_FORMAT = new Intl.NumberFormat('en-US')

const count = (value: number): string => COUNT_FORMAT.format(value)

const CLAUSE_ORDER: readonly EGather[] = [
  EGather.Recall,
  EGather.Read,
  EGather.Search,
  EGather.List,
  EGather.Browse,
  EGather.Run,
  EGather.Watch,
]

export function cloudSentenceOf(views: readonly SentenceInput[]): string {
  const tally = new Map<EGather, number>()
  for (const view of views) {
    if (view.gather === null) continue
    tally.set(view.gather, (tally.get(view.gather) ?? 0) + 1)
  }

  const clauses = CLAUSE_ORDER.filter((gather) => tally.has(gather)).map((gather) => {
    const clause = CLAUSES[gather]
    const many = tally.get(gather) ?? 0
    return `${clause.verb} ${count(many)} ${many === 1 ? clause.noun[0] : clause.noun[1]}`
  })

  const sentence = clauses.join(', ')
  return `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}`
}

export function cloudMeasureOf(views: readonly SentenceInput[]): string {
  const totals = new Map<EGather, number>()

  for (const view of views) {
    if (view.gather === null || view.metric === null) continue
    if (CLAUSES[view.gather].unit === null) continue
    totals.set(view.gather, (totals.get(view.gather) ?? 0) + view.metric)
  }

  return CLAUSE_ORDER.filter((gather) => (totals.get(gather) ?? 0) > 0)
    .map((gather) => {
      const unit = CLAUSES[gather].unit
      const sum = totals.get(gather) ?? 0
      return unit === null ? '' : `, ${count(sum)} ${sum === 1 ? unit[0] : unit[1]}`
    })
    .join('')
}
