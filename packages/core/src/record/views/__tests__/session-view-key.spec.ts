import { describe, expect, it } from 'bun:test'

import { chainBodies } from '../../checkpoint/__tests__/log-corpus'
import { foldKeyOf } from '../../checkpoint/key/fold-key'
import { FOLD_CASES } from '../../checkpoint/key/fold-corpus'
import type { FoldSubject } from '../../checkpoint/key/fold-key'
import { foldKeyOver } from '../../checkpoint/key/fold-key'
import type { FoldCase } from '../../checkpoint/key/fold-case'
import { toWire } from '../../checkpoint/wire'
import type { RecordEvent, RecordEventBody } from '../../event'
import type { PluginViewFold } from '../plugin-view'
import {
  initialSessionViewState,
  stepSessionViewWith,
  type SessionViewState,
} from '../session-view'
import { SESSION_VIEW_ADVANCED_BY_EVERY_EVENT, sessionViewKeyOf } from '../session-view-key'

const PING = { type: 'plugin-ping' } as unknown as RecordEventBody

const counter = (args: { name: string; reads: string }): PluginViewFold<number> => ({
  name: args.name,
  initial: 0,
  fold: (state, event) => (event.type === args.reads ? state + 1 : state),
})

const pathsChangedBy = (count: number): string[] => {
  const folded = chainBodies(Array.from({ length: count }, () => PING)).reduce(
    (state, event) => stepSessionViewWith({ state, views: [], event }),
    initialSessionViewState,
  )
  const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value)
  const walk = (args: { before: unknown; after: unknown; path: string[] }): string[] => {
    const { before, after, path } = args
    if (!isRecord(before) || !isRecord(after)) {
      return JSON.stringify(before) === JSON.stringify(after) ? [] : [path.join('.')]
    }
    return [...new Set([...Object.keys(before), ...Object.keys(after)])].flatMap((key) =>
      walk({ before: before[key], after: after[key], path: [...path, key] }),
    )
  }
  return walk({ before: toWire(initialSessionViewState), after: toWire(folded), path: [] })
}

const withFactAdded = (state: SessionViewState): SessionViewState => ({
  ...state,
  facts: { ...state.facts, addedLater: null } as SessionViewState['facts'],
})

const subjectAddingAFact: FoldSubject<SessionViewState> = {
  initial: withFactAdded(initialSessionViewState),
  fold: ({ state, events }) =>
    events.reduce(
      (folded, event) => withFactAdded(stepSessionViewWith({ state: folded, views: [], event })),
      state,
    ),
  ignored: SESSION_VIEW_ADVANCED_BY_EVERY_EVENT,
}

type Slice = Exclude<keyof SessionViewState, 'at' | 'pluginViews'>

const mutatorsBySlice: { [K in Slice]: (value: SessionViewState[K]) => SessionViewState[K] } = {
  facts: (facts) => ({ ...facts, addedLater: null }) as typeof facts,
  meter: (meter) => ({
    ...meter,
    used: (meter.used ?? 0) + 1,
    window: (meter.window ?? 0) + 1,
  }),
  spend: (spend) => ({
    rows: spend.rows.map((row) => ({ ...row, inputTokens: row.inputTokens * 2 })),
  }),
  checkouts: (checkouts) => ({ ...checkouts, mutated: true }) as typeof checkouts,
  pending: (pending) => ({ ...pending, mutated: true }) as typeof pending,
  failure: (failure) => ({ ...failure, mutated: true }) as typeof failure,
}

const subjectMutating = <K extends Slice>(slice: K): FoldSubject<SessionViewState> => {
  const mutate = mutatorsBySlice[slice]
  const stepMutated = (args: { state: SessionViewState; event: RecordEvent }): SessionViewState => {
    const next = stepSessionViewWith({ state: args.state, views: [], event: args.event })
    const moved = JSON.stringify(toWire(next[slice])) !== JSON.stringify(toWire(args.state[slice]))
    return moved ? { ...next, [slice]: mutate(next[slice]) } : next
  }
  return {
    initial: initialSessionViewState,
    fold: ({ state, events }) =>
      events.reduce((folded, event) => stepMutated({ state: folded, event }), state),
    ignored: SESSION_VIEW_ADVANCED_BY_EVERY_EVENT,
  }
}

describe('the fields every event advances in the session view', () => {
  it('are exactly the fields an event that no fold reads changes', () => {
    const ignored = SESSION_VIEW_ADVANCED_BY_EVERY_EVENT.map((path) => path.join('.')).sort()
    expect(pathsChangedBy(3).sort()).toEqual(ignored)
  })

  it('leave no other field changed by one event', () => {
    const ignored = new Set(SESSION_VIEW_ADVANCED_BY_EVERY_EVENT.map((path) => path.join('.')))
    expect(pathsChangedBy(1).filter((path) => !ignored.has(path))).toEqual([])
  })
})

describe('sessionViewKeyOf', () => {
  it('is a sha256 hex string that does not move between calls', () => {
    const key = sessionViewKeyOf({ views: [] })
    expect(key).toMatch(/^[0-9a-f]{64}$/)
    expect(sessionViewKeyOf({ views: [] })).toBe(key)
  })

  it('moves when a status fact joins the fold', () => {
    const key = sessionViewKeyOf({ views: [] })
    const grown = foldKeyOver({ subject: subjectAddingAFact, views: [] })
    expect(grown).not.toBe(key)
  })

  it.each(['facts', 'meter', 'spend', 'checkouts', 'pending', 'failure'] as const)(
    'moves when the %s slice folds an event differently',
    (slice) => {
      const mutated = foldKeyOver({ subject: subjectMutating(slice), views: [] })
      expect(mutated).not.toBe(sessionViewKeyOf({ views: [] }))
    },
  )

  it('stays put when a corpus case adds an event type that no session view fold reads', () => {
    const extra: FoldCase = { name: 'plugin-ping', prefix: [], event: PING }
    expect(sessionViewKeyOf({ views: [], corpus: [...FOLD_CASES, extra] })).toBe(
      sessionViewKeyOf({ views: [] }),
    )
  })

  it('moves when a plugin view folds an event the corpus carries', () => {
    const views = [counter({ name: 'a', reads: 'user-said' })]
    expect(sessionViewKeyOf({ views })).not.toBe(sessionViewKeyOf({ views: [] }))
  })

  it('does not depend on the order of the views', () => {
    const first = counter({ name: 'first', reads: 'user-said' })
    const second = counter({ name: 'second', reads: 'tool-result' })
    expect(sessionViewKeyOf({ views: [first, second] })).toBe(
      sessionViewKeyOf({ views: [second, first] }),
    )
  })

  it('moves when a view declares a probe that it folds', () => {
    const probed: PluginViewFold<number> = {
      ...counter({ name: 'probed', reads: 'plugin-ping' }),
      probes: [[PING]],
    }
    expect(sessionViewKeyOf({ views: [probed] })).not.toBe(sessionViewKeyOf({ views: [] }))
  })

  it('differs from the host key', () => {
    expect(sessionViewKeyOf({ views: [] })).not.toBe(foldKeyOf({ views: [] }))
  })
})
