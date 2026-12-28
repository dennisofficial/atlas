import { ESplitKind, bandPointsOf, type SplitPoint } from './split-window'

export enum ESplitDecidedBy {
  Jev = 'jev',
  Fallback = 'fallback',
}

export type SplitChoice = {
  seq: number
  kind: ESplitKind
  percent: number
  decidedBy: ESplitDecidedBy
  score?: number | undefined
}

export const SPLIT_TIERS: readonly (readonly ESplitKind[])[] = [
  [ESplitKind.Message, ESplitKind.Turn],
  [ESplitKind.Notice],
  [ESplitKind.Step],
]

export const SPLIT_MIDDLE_PERCENT = 50

export const SPLIT_MIN_RANGE_PERCENT = 20

export const distanceFromMiddle = (percent: number): number =>
  Math.abs(percent - SPLIT_MIDDLE_PERCENT)

export const splitTierOf = (kind: ESplitKind): number =>
  SPLIT_TIERS.findIndex((tier) => tier.includes(kind))

export const askablePointsOf = ({
  points,
}: {
  points: readonly SplitPoint[]
}): readonly SplitPoint[] => points.filter((point) => point.toolOnly !== true)

export function tierPointsOf({ points }: { points: readonly SplitPoint[] }): readonly SplitPoint[] {
  const kind = askedKindsOf({ points })
  if (kind === undefined) return []
  const band = bandPointsOf(askablePointsOf({ points }))
  return band.filter((point) => kind.includes(point.kind))
}

export function askedKindsOf({
  points,
}: {
  points: readonly SplitPoint[]
}): readonly ESplitKind[] | undefined {
  const band = bandPointsOf(askablePointsOf({ points }))
  const index = SPLIT_TIERS.findIndex((kinds) => band.some((point) => kinds.includes(point.kind)))
  if (index < 0) return undefined
  return SPLIT_TIERS.slice(0, index + 1).flat()
}

const nearestMiddle = (points: readonly SplitPoint[]): SplitPoint | undefined =>
  points.reduce<SplitPoint | undefined>(
    (best, point) =>
      best === undefined || distanceFromMiddle(point.percent) < distanceFromMiddle(best.percent)
        ? point
        : best,
    undefined,
  )

const choiceOf = (args: {
  point: SplitPoint
  decidedBy: ESplitDecidedBy
  score?: number | undefined
}): SplitChoice => ({
  seq: args.point.seq,
  kind: args.point.kind,
  percent: args.point.percent,
  decidedBy: args.decidedBy,
  ...(args.score === undefined ? {} : { score: args.score }),
})

export function fallbackSplitOf(points: readonly SplitPoint[]): SplitChoice | undefined {
  const tier = tierPointsOf({ points })
  const point =
    nearestMiddle(tier.length > 0 ? tier : bandPointsOf(points)) ??
    nearestMiddle(points.filter((held) => held.percent >= SPLIT_MIN_RANGE_PERCENT))
  return point === undefined ? undefined : choiceOf({ point, decidedBy: ESplitDecidedBy.Fallback })
}

export const splitScoreKey = (name: 'start' | 'settled', seq: number): string => `${name}_${seq}`

export function splitScoreOf(args: {
  scores: Readonly<Record<string, number>>
  seq: number
}): number | undefined {
  const start = args.scores[splitScoreKey('start', args.seq)]
  const settled = args.scores[splitScoreKey('settled', args.seq)]
  if (start === undefined || settled === undefined) return undefined
  if (!Number.isFinite(start) || !Number.isFinite(settled)) return undefined
  return start * settled
}

export function scoredSplitOf(args: {
  points: readonly SplitPoint[]
  scores: Readonly<Record<string, number>>
}): SplitChoice | undefined {
  const scored = tierPointsOf({ points: args.points }).flatMap((point) => {
    const score = splitScoreOf({ scores: args.scores, seq: point.seq })
    return score === undefined ? [] : [{ point, score }]
  })
  const best = scored.reduce<{ point: SplitPoint; score: number } | undefined>(
    (held, candidate) => {
      if (held === undefined) return candidate
      if (candidate.score > held.score) return candidate
      if (candidate.score < held.score) return held
      return distanceFromMiddle(candidate.point.percent) < distanceFromMiddle(held.point.percent)
        ? candidate
        : held
    },
    undefined,
  )
  if (best === undefined) return fallbackSplitOf(args.points)
  return choiceOf({ point: best.point, decidedBy: ESplitDecidedBy.Jev, score: best.score })
}
