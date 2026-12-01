import { describe, expect, it } from 'bun:test'

import type { RecordEvent } from '../../event'
import { decodeHostState, encodeHostState } from '../codec'
import {
  foldFrameOf,
  foldHostState,
  initialHostState,
  stepHostState,
  type HostState,
} from '../host-state'
import { foldKeyOf } from '../key'
import { olderRowCutoffOf } from '../plan'
import { generateLog } from './log-corpus'

const EXPECTED = foldKeyOf({ views: [] })

const canonOf = (state: HostState): string => {
  const encoded = encodeHostState(state)
  if ('oversize' in encoded) throw new Error('oversize')
  return encoded.json
}

const roundTrip = (state: HostState): HostState => {
  const encoded = encodeHostState(state)
  if ('oversize' in encoded) throw new Error('oversize')
  const decoded = decodeHostState({
    json: encoded.json,
    digest: encoded.digest,
    foldVersion: EXPECTED,
    expected: EXPECTED,
  })
  if (decoded === undefined) throw new Error('decode failed')
  return decoded
}

const splitsOf = (log: readonly RecordEvent[]): number[] => {
  const step = Math.max(1, Math.floor(log.length / 12))
  return Array.from({ length: Math.floor(log.length / step) }, (_, index) => index * step)
}

const foldPrefix = (log: readonly RecordEvent[], k: number): HostState =>
  foldHostState({ state: initialHostState, events: log.slice(0, k) })

describe('fold(checkpoint(prefix) + suffix) == fold(full)', () => {
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    it(`holds at every sampled split of an edit-free log, seed ${seed}`, () => {
      const log = generateLog({ seed, turns: 14, edits: false })
      const full = canonOf(foldHostState({ state: initialHostState, events: log }))
      for (const k of splitsOf(log)) {
        const resumed = foldHostState({
          state: roundTrip(foldPrefix(log, k)),
          events: log.slice(k),
        })
        expect(canonOf(resumed)).toBe(full)
      }
    })

    it(`holds from every row at or below the edit cutoff of a log with edits, seed ${seed}`, () => {
      const log = generateLog({ seed, turns: 14, edits: true })
      const full = canonOf(foldHostState({ state: initialHostState, events: log }))
      for (const k of splitsOf(log)) {
        const suffix = log.slice(k)
        const cutoff = olderRowCutoffOf(suffix)
        if (cutoff !== undefined && k > cutoff) continue
        const resumed = foldHostState({ state: roundTrip(foldPrefix(log, k)), events: suffix })
        expect(canonOf(resumed)).toBe(full)
      }
    })
  }

  for (const seed of [1, 2, 3, 4, 5, 6]) {
    it(`folds a log with edits in slices exactly as in one pass, seed ${seed}`, () => {
      const log = generateLog({ seed, turns: 14, edits: true })
      const full = canonOf(foldHostState({ state: initialHostState, events: log }))
      for (const size of [1, 5, 17]) {
        const frame = foldFrameOf({ state: initialHostState, events: log })
        let state = initialHostState
        for (let from = 0; from < log.length; from += size) {
          state = foldHostState({ state, events: log.slice(from, from + size), frame })
        }
        expect(canonOf(state)).toBe(full)
      }
    })
  }

  it('equals one event at a time stepping on an edit-free log', () => {
    const log = generateLog({ seed: 11, turns: 20, edits: false })
    const stepped = log.reduce(stepHostState, initialHostState)
    expect(canonOf(stepped)).toBe(canonOf(foldHostState({ state: initialHostState, events: log })))
  })
})

const discoveredOf = (log: readonly RecordEvent[]): readonly string[] =>
  log.flatMap((event) =>
    event.type === 'tool-result' && event.discoveredTools !== undefined
      ? event.discoveredTools
      : [],
  )

describe('the generated corpus exercises a real discovery', () => {
  it('carries search results whose names the fold selects', () => {
    const log = generateLog({ seed: 1, turns: 14, edits: false })
    const state = foldHostState({ state: initialHostState, events: log })

    expect(discoveredOf(log).length).toBeGreaterThan(0)
    expect(state.tools.names.length).toBeGreaterThan(0)
    expect(new Set(state.tools.names)).toEqual(new Set(discoveredOf(log)))
  })

  it('carries discovery into a corpus with edits too', () => {
    expect(discoveredOf(generateLog({ seed: 1, turns: 14, edits: true })).length).toBeGreaterThan(0)
  })

  it('keeps the discovery selection equal across every checkpoint prefix', () => {
    const log = generateLog({ seed: 1, turns: 14, edits: false })
    const full = foldHostState({ state: initialHostState, events: log })

    for (const k of splitsOf(log)) {
      const resumed = foldHostState({
        state: roundTrip(foldPrefix(log, k)),
        events: log.slice(k),
      })
      expect(resumed.tools.names).toEqual(full.tools.names)
    }
  })
})
