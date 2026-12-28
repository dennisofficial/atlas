import { describe, expect, it } from 'bun:test'

import {
  distanceFromMiddle,
  ESplitDecidedBy,
  fallbackSplitOf,
  scoredSplitOf,
  splitTierOf,
  tierPointsOf,
} from '../split-choice'
import { ESplitKind, type SplitPoint } from '../split-window'

const point = (args: {
  seq: number
  kind: ESplitKind
  percent: number
  label?: number
  toolOnly?: boolean
}): SplitPoint => ({
  label: args.label ?? args.seq,
  seq: args.seq,
  kind: args.kind,
  percent: args.percent,
  lastRequest: '',
  before: '',
  arrived: '',
  next: '',
  ...(args.toolOnly === true ? { toolOnly: true } : {}),
})

describe('splitTierOf', () => {
  it('orders a turn start and an operator message above a notice, and a notice above a step', () => {
    expect(splitTierOf(ESplitKind.Message)).toBe(0)
    expect(splitTierOf(ESplitKind.Turn)).toBe(0)
    expect(splitTierOf(ESplitKind.Notice)).toBe(1)
    expect(splitTierOf(ESplitKind.Step)).toBe(2)
  })
})

describe('tierPointsOf', () => {
  it('uses only the highest kind present', () => {
    const points = [
      point({ seq: 1, kind: ESplitKind.Step, percent: 50 }),
      point({ seq: 2, kind: ESplitKind.Notice, percent: 55 }),
      point({ seq: 3, kind: ESplitKind.Message, percent: 60 }),
    ]

    expect(tierPointsOf({ points }).map((held) => held.seq)).toEqual([3])
  })

  it('falls to the next kind when the band holds none of the higher one', () => {
    const points = [
      point({ seq: 1, kind: ESplitKind.Message, percent: 10 }),
      point({ seq: 2, kind: ESplitKind.Notice, percent: 45 }),
      point({ seq: 3, kind: ESplitKind.Step, percent: 50 }),
    ]

    expect(tierPointsOf({ points }).map((held) => held.seq)).toEqual([2])
  })
})

describe('the points Jev is asked about', () => {
  it('never asks about a tool-only point while the band holds a real one', () => {
    const points = [
      point({ seq: 1, kind: ESplitKind.Step, percent: 45, toolOnly: true }),
      point({ seq: 2, kind: ESplitKind.Step, percent: 50 }),
      point({ seq: 3, kind: ESplitKind.Step, percent: 55, toolOnly: true }),
    ]

    expect(tierPointsOf({ points }).map((held) => held.seq)).toEqual([2])
  })

  it('drops the step tier when only tool-only step points sit in it', () => {
    const points = [
      point({ seq: 1, kind: ESplitKind.Step, percent: 45, toolOnly: true }),
      point({ seq: 2, kind: ESplitKind.Notice, percent: 20 }),
    ]

    expect(tierPointsOf({ points })).toEqual([])
  })
})

describe('fallbackSplitOf', () => {
  it('takes the point nearest the middle of the band', () => {
    const points = [
      point({ seq: 1, kind: ESplitKind.Notice, percent: 32 }),
      point({ seq: 2, kind: ESplitKind.Notice, percent: 48 }),
      point({ seq: 3, kind: ESplitKind.Notice, percent: 66 }),
    ]

    expect(fallbackSplitOf(points)).toMatchObject({
      seq: 2,
      decidedBy: ESplitDecidedBy.Fallback,
    })
  })

  it('takes the point nearest the middle outside the band when no kind has a point in it', () => {
    const points = [
      point({ seq: 1, kind: ESplitKind.Message, percent: 10 }),
      point({ seq: 2, kind: ESplitKind.Step, percent: 85 }),
    ]

    expect(fallbackSplitOf(points)).toMatchObject({ seq: 2, decidedBy: ESplitDecidedBy.Fallback })
  })

  it('takes no point outside the band when none leaves a range worth summarising', () => {
    const points = [
      point({ seq: 1, kind: ESplitKind.Message, percent: 5 }),
      point({ seq: 2, kind: ESplitKind.Step, percent: 10 }),
    ]

    expect(fallbackSplitOf(points)).toBeUndefined()
  })

  it('takes a tool-only point when the band holds nothing else', () => {
    const points = [
      point({ seq: 1, kind: ESplitKind.Step, percent: 42, toolOnly: true }),
      point({ seq: 2, kind: ESplitKind.Step, percent: 56, toolOnly: true }),
    ]

    expect(fallbackSplitOf(points)).toMatchObject({ seq: 2 })
  })
})

describe('scoredSplitOf', () => {
  const points = [
    point({ seq: 11, kind: ESplitKind.Turn, percent: 40 }),
    point({ seq: 12, kind: ESplitKind.Turn, percent: 55 }),
    point({ seq: 13, kind: ESplitKind.Notice, percent: 50 }),
  ]

  it('multiplies the two questions and takes the highest score', () => {
    const choice = scoredSplitOf({
      points,
      scores: { start_11: 0.9, settled_11: 0.4, start_12: 0.8, settled_12: 0.9, start_13: 1 },
    })

    expect(choice).toMatchObject({ seq: 12, decidedBy: ESplitDecidedBy.Jev })
    expect(choice?.score).toBeCloseTo(0.72)
  })

  it('sends a tie to the point nearest the middle', () => {
    const choice = scoredSplitOf({
      points,
      scores: { start_11: 0.8, settled_11: 0.5, start_12: 0.5, settled_12: 0.8 },
    })

    expect(choice?.seq).toBe(12)
  })

  it('falls back within the highest kind when only a lower kind was scored', () => {
    const choice = scoredSplitOf({
      points,
      scores: { start_12: 0.1, settled_12: 0.1, start_13: 1, settled_13: 1 },
    })

    expect(choice?.seq).toBe(12)
  })

  it('ignores a high score on a tool-only point', () => {
    const choice = scoredSplitOf({
      points: [
        point({ seq: 1, kind: ESplitKind.Turn, percent: 45 }),
        point({ seq: 2, kind: ESplitKind.Step, percent: 50, toolOnly: true }),
      ],
      scores: { start_1: 0.4, settled_1: 0.4, start_2: 1, settled_2: 1 },
    })

    expect(choice).toMatchObject({ seq: 1, decidedBy: ESplitDecidedBy.Jev })
  })

  it('falls back to the point nearest the middle when the classifier answered nothing', () => {
    expect(scoredSplitOf({ points, scores: {} })).toMatchObject({
      seq: 12,
      decidedBy: ESplitDecidedBy.Fallback,
    })
  })
})

describe('distanceFromMiddle', () => {
  it('measures the distance from fifty percent', () => {
    expect(distanceFromMiddle(30)).toBe(20)
    expect(distanceFromMiddle(70)).toBe(20)
    expect(distanceFromMiddle(50)).toBe(0)
  })
})
