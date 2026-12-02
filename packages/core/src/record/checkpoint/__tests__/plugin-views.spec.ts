import { describe, expect, it } from 'bun:test'

import type { RecordEvent } from '../../event'
import { EPluginViewEvents, pluginViewOf, UnknownPluginViewError } from '../../views/plugin-view'
import type { PluginViewFold } from '../../views/plugin-view'
import { EMPTY_VISIBILITY, isSurviving, isVisible, stepVisibility } from '../../visibility'
import { decodeHostState, encodeHostState } from '../codec'
import { foldHostState, initialHostState, type HostState } from '../host-state'
import { foldKeyOf } from '../key'
import { isHolderStateType } from '../types'
import { generateLog } from './log-corpus'

const typeCounts: PluginViewFold<Readonly<Record<string, number>>> = {
  name: 'type-counts',
  initial: {},
  fold: (state, event) => ({ ...state, [event.type]: (state[event.type] ?? 0) + 1 }),
}

const visibleCounts: PluginViewFold<Readonly<Record<string, number>>> = {
  name: 'visible-counts',
  initial: {},
  events: EPluginViewEvents.Visible,
  fold: (state, event) =>
    event.type === 'turn-ended' ? state : { ...state, [event.type]: (state[event.type] ?? 0) + 1 },
}

const survivingCounts: PluginViewFold<Readonly<Record<string, number>>> = {
  name: 'surviving-counts',
  initial: {},
  events: EPluginViewEvents.Surviving,
  fold: (state, event) => ({ ...state, [event.type]: (state[event.type] ?? 0) + 1 }),
}

const VIEWS = [typeCounts, visibleCounts, survivingCounts]

const countsOf = (events: readonly RecordEvent[]): Record<string, number> => {
  const counts: Record<string, number> = {}
  for (const event of events) counts[event.type] = (counts[event.type] ?? 0) + 1
  return counts
}

const finalVisibility = (log: readonly RecordEvent[]) =>
  log.reduce(stepVisibility, EMPTY_VISIBILITY)

const cachedOf = (log: readonly RecordEvent[]): RecordEvent[] => {
  const visibility = finalVisibility(log)
  return log.filter((event) => isVisible(visibility, event) || isHolderStateType(event.type))
}

const visibleOf = (log: readonly RecordEvent[]): RecordEvent[] => {
  const visibility = finalVisibility(log)
  return log.filter((event) => event.type !== 'turn-ended' && isVisible(visibility, event))
}

const survivingOf = (log: readonly RecordEvent[]): RecordEvent[] => {
  const visibility = finalVisibility(log)
  return log.filter((event) => isSurviving(visibility, event))
}

const foldOf = (log: readonly RecordEvent[]): HostState =>
  foldHostState({ state: initialHostState, events: log, views: VIEWS })

const VERSION = foldKeyOf({ views: VIEWS })

const roundTrip = (state: HostState): HostState => {
  const encoded = encodeHostState(state)
  const decoded = decodeHostState({
    json: encoded.json,
    digest: encoded.digest,
    foldVersion: VERSION,
    expected: VERSION,
  })
  if (decoded === undefined) throw new Error('decode failed')
  return decoded
}

describe('F17 plugin views', () => {
  for (const seed of [1, 2, 3, 4]) {
    it(`folds a cached view as the events the plugin context lists, seed ${seed}`, () => {
      const log = generateLog({ seed, turns: 12, edits: true })
      expect(foldOf(log).pluginViews['type-counts']).toEqual(countsOf(cachedOf(log)))
    })

    it(`folds a visible view as the visible events only, seed ${seed}`, () => {
      const log = generateLog({ seed, turns: 12, edits: true })
      expect(foldOf(log).pluginViews['visible-counts']).toEqual(countsOf(visibleOf(log)))
    })

    it(`folds a surviving view as every event no rewind dropped, seed ${seed}`, () => {
      const log = generateLog({ seed, turns: 12, edits: true })
      expect(foldOf(log).pluginViews['surviving-counts']).toEqual(countsOf(survivingOf(log)))
    })

    it(`resumes from a stored prefix as in one pass, seed ${seed}`, () => {
      const log = generateLog({ seed, turns: 12, edits: false })
      const full = foldOf(log)
      for (const k of [1, Math.floor(log.length / 3), log.length - 1]) {
        const prefix = roundTrip(
          foldHostState({ state: initialHostState, events: log.slice(0, k), views: VIEWS }),
        )
        const resumed = foldHostState({ state: prefix, events: log.slice(k), views: VIEWS })
        expect(resumed.pluginViews).toEqual(full.pluginViews)
      }
    })
  }

  it('keeps the bag of a state whose views did not change', () => {
    const log = generateLog({ seed: 1, turns: 3, edits: false })
    const state = foldOf(log)
    const same: PluginViewFold<number> = { name: 'idle', initial: 0, fold: (value) => value }
    const next = foldHostState({ state, events: [], views: [same] })
    expect(next.pluginViews).toBe(state.pluginViews)
  })

  it('reads the initial value of a registered view before its first change', () => {
    expect(pluginViewOf({ views: VIEWS, bag: {}, name: 'type-counts' })).toEqual({})
  })

  it('refuses a view that is not registered', () => {
    expect(() => pluginViewOf({ views: VIEWS, bag: {}, name: 'absent' })).toThrow(
      UnknownPluginViewError,
    )
  })

  it('moves the fold key with the registered views', () => {
    expect(foldKeyOf({ views: VIEWS })).not.toBe(foldKeyOf({ views: [] }))
  })
})
