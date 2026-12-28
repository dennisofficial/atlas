import { describe, expect, it } from 'bun:test'

import { EClassifierFault } from '../../ports/classifier.port'
import { ESplitDecidedBy } from '../split-choice'
import { decideSplit, ESplitFallback, type SplitAsk, type SplitClassify } from '../split-decision'
import { ESplitKind, type SplitPoint, type SplitWindow } from '../split-window'

const point = (args: {
  seq: number
  label: number
  kind: ESplitKind
  percent: number
  toolOnly?: boolean
}): SplitPoint => ({
  seq: args.seq,
  label: args.label,
  kind: args.kind,
  percent: args.percent,
  lastRequest: 'ship the parser',
  before: 'I read the router.',
  arrived: args.kind === ESplitKind.Step ? '' : 'the operator asked for the parser',
  next: 'starting on the parser',
  ...(args.toolOnly === true ? { toolOnly: true } : {}),
})

const windowOf = (points: readonly SplitPoint[]): SplitWindow => ({
  floor: 0,
  fromSeq: 1,
  throughSeq: 100,
  weight: 1_000,
  points,
})

const answering = (
  scores: Readonly<Record<number, number>>,
): { classify: SplitClassify; asks: SplitAsk[] } => {
  const asks: SplitAsk[] = []
  const classify: SplitClassify = async (ask) => {
    asks.push(ask)
    const answers = Object.fromEntries(
      Object.keys(ask.questions).flatMap((name) => {
        const seq = Number(name.split('_')[1])
        return [[name, { noul: scores[seq] ?? 0 }]]
      }),
    )
    return { ok: true, model: 'jev', answers }
  }
  return { classify, asks }
}

const tiered = (): SplitPoint[] => [
  point({ seq: 2, label: 1, kind: ESplitKind.Turn, percent: 35 }),
  point({ seq: 5, label: 2, kind: ESplitKind.Turn, percent: 50 }),
  point({ seq: 7, label: 3, kind: ESplitKind.Notice, percent: 60 }),
  point({ seq: 9, label: 4, kind: ESplitKind.Step, percent: 65 }),
]

describe('decideSplit', () => {
  it('asks only about the points of the highest kind present', async () => {
    const { classify, asks } = answering({ 2: 0.1, 5: 0.9 })

    const decision = await decideSplit({ window: windowOf(tiered()), classify })

    expect(asks).toHaveLength(1)
    expect(Object.keys(asks[0]?.questions ?? {}).sort()).toEqual([
      'settled_2',
      'settled_5',
      'start_2',
      'start_5',
    ])
    expect(decision.choice).toMatchObject({ seq: 5, decidedBy: ESplitDecidedBy.Jev })
    expect(decision.fallback).toBeUndefined()
  })

  it('asks once per batch of eight points', async () => {
    const points = Array.from({ length: 20 }, (_, index) =>
      point({ seq: index + 1, label: index + 1, kind: ESplitKind.Turn, percent: 40 }),
    )
    const { classify, asks } = answering({})

    await decideSplit({ window: windowOf(points), classify })

    expect(asks).toHaveLength(3)
  })

  it('retries a failed batch once and keeps the scores of the others', async () => {
    const points = Array.from({ length: 10 }, (_, index) =>
      point({ seq: index + 1, label: index + 1, kind: ESplitKind.Turn, percent: 40 }),
    )
    const { classify: answers } = answering({ 9: 0.9 })
    let calls = 0
    const classify: SplitClassify = async (ask) => {
      calls += 1
      if (calls === 1) return { ok: false, fault: EClassifierFault.Unavailable, detail: 'off' }
      return answers(ask)
    }

    const decision = await decideSplit({ window: windowOf(points), classify })

    expect(calls).toBe(3)
    expect(decision.choice).toMatchObject({ seq: 9, decidedBy: ESplitDecidedBy.Jev })
  })

  it('records the fault of a batch that failed twice and falls back to the middle', async () => {
    let calls = 0
    const classify: SplitClassify = async () => {
      calls += 1
      return { ok: false, fault: EClassifierFault.Malformed, detail: 'no json' }
    }

    const decision = await decideSplit({ window: windowOf(tiered()), classify })

    expect(calls).toBe(2)
    expect(decision.choice).toMatchObject({ seq: 5, decidedBy: ESplitDecidedBy.Fallback })
    expect(decision.fallback).toBe(ESplitFallback.NoScores)
    expect(decision.faults).toEqual([{ fault: EClassifierFault.Malformed, detail: 'no json' }])
  })

  it('records a classifier that threw as unavailable', async () => {
    const classify: SplitClassify = async () => undefined

    const decision = await decideSplit({ window: windowOf(tiered()), classify })

    expect(decision.faults).toEqual([{ fault: EClassifierFault.Unavailable, detail: 'no answer' }])
    expect(decision.fallback).toBe(ESplitFallback.NoScores)
  })

  it('falls back without asking when the classifier is off', async () => {
    const decision = await decideSplit({ window: windowOf(tiered()) })

    expect(decision.choice).toMatchObject({ seq: 5, decidedBy: ESplitDecidedBy.Fallback })
    expect(decision.fallback).toBe(ESplitFallback.ClassifierOff)
    expect(decision.batches).toBe(0)
  })

  it('falls back without asking when the band holds only tool-only points', async () => {
    const { classify, asks } = answering({})
    const decision = await decideSplit({
      window: windowOf([
        point({ seq: 4, label: 0, kind: ESplitKind.Step, percent: 44, toolOnly: true }),
        point({ seq: 5, label: 0, kind: ESplitKind.Step, percent: 52, toolOnly: true }),
      ]),
      classify,
    })

    expect(asks).toEqual([])
    expect(decision.fallback).toBe(ESplitFallback.NoPoints)
    expect(decision.choice).toMatchObject({ seq: 5, decidedBy: ESplitDecidedBy.Fallback })
  })

  it('takes the nearest point outside the band when the band holds no point at all', async () => {
    const decision = await decideSplit({
      window: windowOf([point({ seq: 1, label: 1, kind: ESplitKind.Turn, percent: 90 })]),
      classify: answering({}).classify,
    })

    expect(decision.choice).toMatchObject({ seq: 1, decidedBy: ESplitDecidedBy.Fallback })
    expect(decision.fallback).toBe(ESplitFallback.NoPoints)
  })

  it('is undefined when no point outside the band leaves a range worth summarising', async () => {
    const decision = await decideSplit({
      window: windowOf([point({ seq: 1, label: 1, kind: ESplitKind.Turn, percent: 10 })]),
      classify: answering({}).classify,
    })

    expect(decision.choice).toBeUndefined()
    expect(decision.fallback).toBe(ESplitFallback.NoPoints)
  })

  it('ignores a score that is not a finite number', async () => {
    const decision = await decideSplit({
      window: windowOf(tiered()),
      classify: async () => ({
        ok: true,
        model: 'jev',
        answers: { start_2: { noul: Number.NaN }, settled_2: { noul: 1 }, start_5: { noul: 1 } },
      }),
    })

    expect(decision.choice).toMatchObject({ seq: 5 })
  })
})
