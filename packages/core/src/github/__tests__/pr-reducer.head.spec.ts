import { describe, expect, it } from 'bun:test'

import type { PrFoldState } from '../pr-fold-state'
import {
  EPrSource,
  EPrState,
  type MergeabilitySample,
  type PrObservation,
  type PullSample,
} from '../pr-observation'
import {
  applyPrObservation,
  EPullReadTiming,
  provenanceAdvancedBetween,
  pullReadsDueOf,
} from '../pr-reducer'
import { throughStoredRow } from './stored-row.fixture'

const OLD = '6958789ee0000000000000000000000000000000'
const NEW = '27114018c0000000000000000000000000000000'
const SECOND = '2027-01-01T11:13:15Z'
const NEXT_SECOND = '2027-01-01T11:13:16Z'

const at = (ms: number): string => new Date(Date.parse(SECOND) + ms).toISOString()

const pull = (overrides: Partial<PullSample> = {}): PullSample => ({
  repoFullName: 'dennisofficial/atlas',
  prNumber: 4040,
  title: 'give each routine a folder',
  url: 'https://github.com/dennisofficial/atlas/pull/4040',
  state: EPrState.Open,
  headBranch: 'dennis/routine-folder',
  headSha: OLD,
  headRepoFullName: 'dennisofficial/atlas',
  baseBranch: 'main',
  pullUpdatedAt: SECOND,
  closedAt: null,
  mergedAt: null,
  ...overrides,
})

const webhook = (overrides: Partial<PullSample> = {}): PrObservation => ({
  kind: 'pull',
  source: EPrSource.WebhookPull,
  observedAt: at(700),
  sample: pull(overrides),
})

const read = (args: { startedAfterMs: number } & Partial<PullSample>): PrObservation => {
  const { startedAfterMs, ...overrides } = args

  return {
    kind: 'pull',
    source: EPrSource.Poll,
    observedAt: at(startedAfterMs + 200),
    sample: pull({ ...overrides, readAt: at(startedAfterMs) }),
  }
}

const mergeability = (over: Partial<MergeabilitySample>): PrObservation => {
  const sample = {
    headSha: NEW,
    baseBranch: 'main',
    mergeable: true,
    mergeClean: true,
    observedAt: at(2_000),
    ...over,
  }

  return { kind: 'mergeability', source: EPrSource.Poll, observedAt: sample.observedAt, sample }
}

const fold = (
  observations: readonly PrObservation[],
  state: PrFoldState | null = null,
): PrFoldState | null =>
  observations.reduce<PrFoldState | null>(
    (held, observation) => throughStoredRow(applyPrObservation({ observation, state: held }).state),
    state,
  )

function permutationsOf<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) return [[...items]]

  return items.flatMap((item, index) =>
    permutationsOf([...items.slice(0, index), ...items.slice(index + 1)]).map((rest) => [
      item,
      ...rest,
    ]),
  )
}

type Shape = { headSha?: string; baseBranch?: string; state?: EPrState; title?: string }

const shapesInEveryOrder = (observations: readonly PrObservation[]): Shape[] => {
  const shapes = permutationsOf(observations).map((order) => {
    const held = fold(order)?.pull

    return JSON.stringify({
      headSha: held?.headSha,
      baseBranch: held?.baseBranch,
      state: held?.state,
      title: held?.title,
    })
  })

  return [...new Set(shapes)].map((shape) => JSON.parse(shape) as Shape)
}

const shape = (over: Shape = {}): Shape => ({
  headSha: NEW,
  baseBranch: 'main',
  state: EPrState.Open,
  title: 'give each routine a folder',
  ...over,
})

describe('a push and another change in the same second', () => {
  it('takes a read of that second over a webhook of it, whatever the sha text says', () => {
    expect(OLD > NEW).toBe(true)
    expect(shapesInEveryOrder([webhook(), read({ startedAfterMs: 900, headSha: NEW })])).toEqual([
      shape(),
    ])
  })

  it('takes the answer of the read that started last', () => {
    const observations = [
      read({ startedAfterMs: 900, headSha: NEW }),
      read({ startedAfterMs: 400 }),
      webhook(),
    ]

    expect(shapesInEveryOrder(observations)).toEqual([shape()])
  })

  it('keeps the read head through a mergeability write and an earlier read that ends late', () => {
    const state = fold([
      webhook({ headSha: NEW }),
      read({ startedAfterMs: 1_500, headSha: NEW }),
      mergeability({}),
      read({ startedAfterMs: 1_000 }),
    ])

    expect(state?.pull?.headSha).toBe(NEW)
    expect(state?.mergeability?.mergeable).toBe(true)
  })

  it('takes the new base that a read reports for the second of a push', () => {
    const observations = [
      webhook({ headSha: NEW }),
      read({ startedAfterMs: 900, headSha: NEW, baseBranch: 'release' }),
    ]

    expect(shapesInEveryOrder(observations)).toEqual([shape({ baseBranch: 'release' })])
  })

  it('leaves draft when a read says the pull request is ready', () => {
    const observations = [
      webhook({ headSha: NEW, state: EPrState.Draft }),
      webhook(),
      read({ startedAfterMs: 900, headSha: NEW }),
    ]

    expect(shapesInEveryOrder(observations)).toEqual([shape()])
  })

  it('takes every field of the winning sample', () => {
    const observations = [
      webhook({ state: EPrState.Draft, title: 'z' }),
      read({ startedAfterMs: 900, headSha: NEW, baseBranch: 'release', title: 'a' }),
    ]

    expect(shapesInEveryOrder(observations)).toEqual([shape({ baseBranch: 'release', title: 'a' })])
  })

  it('reopens when a read follows a close and a reopen of one second', () => {
    const observations = [
      webhook({ state: EPrState.Closed, closedAt: SECOND }),
      read({ startedAfterMs: 900 }),
    ]

    expect(shapesInEveryOrder(observations)).toEqual([shape({ headSha: OLD })])
  })

  it('lets a merge of the second beat any read of the second', () => {
    const observations = [
      webhook({ state: EPrState.Merged, closedAt: SECOND, mergedAt: SECOND }),
      read({ startedAfterMs: 900, headSha: NEW }),
    ]

    expect(shapesInEveryOrder(observations)).toEqual([
      shape({ headSha: OLD, state: EPrState.Merged }),
    ])
  })

  it('lets a force-push back to the earlier commit land over a read of the second', () => {
    const observations = [
      read({ startedAfterMs: 900, headSha: NEW }),
      webhook({ pullUpdatedAt: NEXT_SECOND }),
    ]

    expect(shapesInEveryOrder(observations)).toEqual([shape({ headSha: OLD })])
  })

  it('stores a later read that reports the same fields', () => {
    const from = fold([read({ startedAfterMs: 400 })])
    const to = fold([read({ startedAfterMs: 900 })], from)

    expect(provenanceAdvancedBetween({ from, to })).toBe(true)
    expect(to?.pull?.readAt).toBe(at(900))
  })

  it('drops the time of the read when a newer webhook wins', () => {
    const state = fold([read({ startedAfterMs: 400 }), webhook({ pullUpdatedAt: NEXT_SECOND })])

    expect(state?.pull?.readAt).toBeNull()
  })
})

describe('the reads due for two samples of one second', () => {
  const held = pull()
  const due = (incoming: Partial<PullSample>, over: Partial<PullSample> = {}) =>
    pullReadsDueOf({ held: pull(over), incoming: pull(incoming) })

  it('reads now and later when a webhook differs in head, base or draft', () => {
    const both = [EPullReadTiming.Now, EPullReadTiming.Later]

    expect(due({ headSha: NEW })).toEqual(both)
    expect(due({ baseBranch: 'release' })).toEqual(both)
    expect(due({ state: EPrState.Draft })).toEqual(both)
    expect(due({ headSha: NEW }, { readAt: at(900) })).toEqual(both)
  })

  it('reads only later when a read differs', () => {
    expect(due({ headSha: NEW, readAt: at(900) })).toEqual([EPullReadTiming.Later])
  })

  it('reads now too when a read reopens a closed sample', () => {
    const both = [EPullReadTiming.Now, EPullReadTiming.Later]
    const closed = { state: EPrState.Closed }

    expect(due({ readAt: at(900) }, closed)).toEqual(both)
    expect(due({ state: EPrState.Draft, readAt: at(900) }, closed)).toEqual(both)
    expect(due({ readAt: at(400) }, { ...closed, readAt: at(900) })).toEqual([
      EPullReadTiming.Later,
    ])
  })

  it('reads nothing when the samples agree, or their seconds differ', () => {
    expect(due({ title: 'renamed' })).toEqual([])
    expect(due({ headSha: NEW, pullUpdatedAt: NEXT_SECOND })).toEqual([])
  })

  it('reads nothing once either sample is merged, or before a sample is held', () => {
    expect(due({ state: EPrState.Merged })).toEqual([])
    expect(due({}, { state: EPrState.Merged })).toEqual([])
    expect(pullReadsDueOf({ held: null, incoming: held })).toEqual([])
  })
})
