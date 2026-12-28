import type { RecordEvent } from '../record/event'
import { ESplitKind, EMPTY_MOMENTS, stepMoments, type Moments } from './split-moments'
import type { SplitFacts } from './split-facts'
import { assistantReplyOf, eventWeightOf } from './split-text'

export { assistantReplyOf } from './split-text'
export { ESplitKind, NOTICE_TYPES, isOperatorMessage } from './split-moments'
export type { MaybeOperator } from './split-moments'

export const SPLIT_BAND_LOW_PERCENT = 30

export const SPLIT_BAND_HIGH_PERCENT = 70

export type { SplitFacts }

export type SplitPoint = {
  label: number
  seq: number
  kind: ESplitKind
  percent: number
  lastRequest: string
  before: string
  arrived: string
  next: string
  facts?: SplitFacts | undefined
  toolOnly?: boolean | undefined
}

export type SplitWindow = {
  floor: number
  fromSeq: number
  throughSeq: number
  weight: number
  points: readonly SplitPoint[]
}

export function splitFloorOf(events: readonly RecordEvent[]): number {
  const rotated = events.findLast((event) => event.type === 'rotated')?.seq ?? 0
  const summarised = events.reduce(
    (highest, event) =>
      event.type === 'history-summarised' ? Math.max(highest, event.throughSeq) : highest,
    0,
  )
  return Math.max(rotated, summarised)
}

const percentOf = (args: { running: number; weight: number }): number =>
  args.weight === 0 ? 0 : Math.round((100 * args.running) / args.weight)

const windowOf = (args: { events: readonly RecordEvent[]; weight: number }): Moments => {
  let running = 0
  let moments = EMPTY_MOMENTS
  for (const event of args.events) {
    moments = stepMoments(moments, {
      event,
      percent: percentOf({ running, weight: args.weight }),
    })
    running += eventWeightOf(event)
  }
  return moments
}

export function splitWindowOf(events: readonly RecordEvent[]): SplitWindow {
  const floor = splitFloorOf(events)
  const window = events.filter((event) => event.seq > floor)
  const last = window.at(-1)
  const weight = window.reduce((total, event) => total + eventWeightOf(event), 0)
  if (last === undefined) {
    return { floor, fromSeq: floor + 1, throughSeq: floor, weight: 0, points: [] }
  }
  const moments = windowOf({ events: window, weight })
  const points = moments.points.map((point) => ({
    label: 0,
    seq: point.seq,
    kind: point.kind,
    percent: point.percent,
    lastRequest: point.lastRequest,
    before: point.before,
    arrived: point.arrived,
    next: nextReplyOf({ window, seq: point.seq }),
    facts: point.facts,
    ...(point.toolOnly ? { toolOnly: true } : {}),
  }))

  return {
    floor,
    fromSeq: window.find((event) => event.type !== 'history-summarised')?.seq ?? last.seq + 1,
    throughSeq: last.seq,
    weight,
    points: labelledOf(points),
  }
}

const labelledOf = (points: readonly SplitPoint[]): readonly SplitPoint[] => {
  let label = 0
  return points.map((point) => {
    if (point.toolOnly === true) return point
    label += 1
    return { ...point, label }
  })
}

function nextReplyOf(args: { window: readonly RecordEvent[]; seq: number }): string {
  const next = args.window.find((event) => event.seq > args.seq && event.type === 'assistant-said')
  return next === undefined || next.type !== 'assistant-said' ? '' : assistantReplyOf(next)
}

export function bandPointsOf(points: readonly SplitPoint[]): readonly SplitPoint[] {
  return points.filter(
    (point) => point.percent >= SPLIT_BAND_LOW_PERCENT && point.percent <= SPLIT_BAND_HIGH_PERCENT,
  )
}
