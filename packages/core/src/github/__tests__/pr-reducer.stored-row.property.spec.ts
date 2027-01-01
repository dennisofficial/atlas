import { describe, expect, it } from 'bun:test'

import type { PrFoldState } from '../pr-fold-state'
import { EPrSource, EPrState, type PrObservation, type PullSample } from '../pr-observation'
import { applyPrObservation, foldPrObservations } from '../pr-reducer'
import { storedPrColumnsOf } from '../pr-stored'
import {
  CLOSED_HEAD,
  mixedObservations,
  pullObservationOf,
  pullSampleOf,
  PUSHED_HEAD,
  randomPermutations,
} from './property.fixture'
import { throughStoredRow } from './stored-row.fixture'

const readOf = (args: { sample: PullSample; afterMs: number }): PrObservation => {
  const readAt = new Date(Date.parse(args.sample.pullUpdatedAt ?? '') + args.afterMs).toISOString()

  return {
    kind: 'pull',
    source: EPrSource.Poll,
    observedAt: readAt,
    sample: { ...args.sample, readAt },
  }
}

const samplesOfOneSecond = (): PrObservation[] => {
  const pushed = pullSampleOf('pull-request-synchronize.json')
  const other = { ...pushed, headSha: CLOSED_HEAD }

  return [
    pullObservationOf('pull-request-synchronize.json'),
    { kind: 'pull', source: EPrSource.WebhookPull, observedAt: '', sample: other },
    readOf({ sample: other, afterMs: 300 }),
    readOf({ sample: pushed, afterMs: 900 }),
    readOf({ sample: { ...pushed, baseBranch: 'release' }, afterMs: 600 }),
  ]
}

const storedFold = (observations: readonly PrObservation[]) =>
  observations.reduce<PrFoldState | null>(
    (held, observation) => throughStoredRow(applyPrObservation({ observation, state: held }).state),
    null,
  )

const columnsOf = (state: PrFoldState | null) =>
  state === null ? null : { ...storedPrColumnsOf(state), checks: state.checks }

describe('through the stored row', () => {
  it('reaches the state an in-memory fold reaches, in every arrival order', () => {
    const observations = [...mixedObservations, ...samplesOfOneSecond()]
    const expected = columnsOf(foldPrObservations({ observations, state: null }).state)

    for (const permutation of randomPermutations({ items: observations, count: 200, seed: 17 })) {
      expect(columnsOf(storedFold(permutation))).toEqual(expected)
    }
    expect(expected?.headSha).toBe(PUSHED_HEAD)
  })

  it('folds generated samples of two seconds into one row, in any order', () => {
    const base = pullSampleOf('pull-request-synchronize.json')
    const first = Date.parse(base.pullUpdatedAt ?? '')
    let seed = 23
    const pick = <T>(values: readonly T[]): T => {
      seed = (seed * 1664525 + 1013904223) % 4294967296

      return values[Math.floor((seed / 4294967296) * values.length)] as T
    }
    const sample = (): PrObservation => {
      const updatedAt = pick([first, first + 1_000])
      const readAfterMs = pick([null, 300, 900])
      const state = pick([EPrState.Open, EPrState.Draft, EPrState.Closed, EPrState.Merged])
      const ended = state === EPrState.Closed || state === EPrState.Merged

      return {
        kind: 'pull',
        source: EPrSource.Poll,
        observedAt: base.pullUpdatedAt ?? '',
        sample: {
          ...base,
          state,
          headSha: pick([PUSHED_HEAD, CLOSED_HEAD]),
          baseBranch: pick(['main', 'release']),
          pullUpdatedAt: new Date(updatedAt).toISOString(),
          closedAt: ended ? new Date(updatedAt).toISOString() : null,
          mergedAt: state === EPrState.Merged ? new Date(updatedAt).toISOString() : null,
          readAt: readAfterMs === null ? null : new Date(updatedAt + readAfterMs).toISOString(),
        },
      }
    }

    for (let round = 0; round < 100; round += 1) {
      const observations = [sample(), sample(), sample(), sample(), sample()]
      const expected = columnsOf(storedFold(observations))

      for (const permutation of randomPermutations({ items: observations, count: 20, seed })) {
        expect(columnsOf(storedFold(permutation))).toEqual(expected)
      }
    }
  })
})
