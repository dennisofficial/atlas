import { describe, expect, it } from 'bun:test'

import { RECORD_ONLY_TYPES, type RecordEventBody } from '../../../event'
import { resourcesViewOf } from '../../../views/resources-view'
import type { PluginViewFold } from '../../../views/plugin-view'
import { CORE_SAMPLES } from '../core-samples'
import type { FoldCase } from '../fold-case'
import { FOLD_CASES } from '../fold-corpus'
import { foldContributionsOf, foldKeyOf } from '../fold-key'

const PING: RecordEventBody = { type: 'plugin-ping' } as unknown as RecordEventBody

const pingCase: FoldCase = { name: 'plugin-ping', prefix: [], event: PING }

const counter = (args: { name: string; reads: string; step?: number }): PluginViewFold<number> => ({
  name: args.name,
  initial: 0,
  fold: (state, event) => (event.type === args.reads ? state + (args.step ?? 1) : state),
})

const namesOf = (views: readonly PluginViewFold[]): string[] =>
  foldContributionsOf({ views }).map((entry) => entry.name)

describe('foldKeyOf', () => {
  it('is a sha256 hex string that does not move between calls', () => {
    const key = foldKeyOf({ views: [] })
    expect(key).toMatch(/^[0-9a-f]{64}$/)
    expect(foldKeyOf({ views: [] })).toBe(key)
    expect(foldKeyOf({ views: [counter({ name: 'a', reads: 'user-said' })] })).toBe(
      foldKeyOf({ views: [counter({ name: 'a', reads: 'user-said' })] }),
    )
  })

  it('does not depend on the order of the views', () => {
    const first = counter({ name: 'first', reads: 'user-said' })
    const second = counter({ name: 'second', reads: 'tool-result' })
    expect(foldKeyOf({ views: [first, second] })).toBe(foldKeyOf({ views: [second, first] }))
  })

  it('moves when a view folds an event the corpus carries', () => {
    const views = [counter({ name: 'a', reads: 'user-said' })]
    expect(foldKeyOf({ views })).not.toBe(foldKeyOf({ views: [] }))
  })

  it('moves when a view changes what its step produces', () => {
    const before = foldKeyOf({ views: [counter({ name: 'a', reads: 'user-said' })] })
    const changed = foldKeyOf({ views: [counter({ name: 'a', reads: 'user-said', step: 2 })] })
    const rerouted = foldKeyOf({ views: [counter({ name: 'a', reads: 'tool-result' })] })
    expect(changed).not.toBe(before)
    expect(rerouted).not.toBe(before)
  })

  it('moves when the resources a plugin announces change', () => {
    const announcing = (announced: readonly string[]) =>
      foldKeyOf({ views: [resourcesViewOf({ announced })] })
    expect(announcing(['skills-changed'])).not.toBe(announcing([]))
    expect(announcing(['skills-changed', 'mcp-server-changed'])).not.toBe(
      announcing(['skills-changed']),
    )
    expect(announcing(['skills-changed'])).toBe(announcing(['skills-changed']))
  })

  it('moves when a view declares a probe that it folds', () => {
    const probed: PluginViewFold<number> = {
      ...counter({ name: 'probed', reads: 'plugin-ping' }),
      probes: [[PING]],
    }
    expect(foldKeyOf({ views: [probed] })).not.toBe(foldKeyOf({ views: [] }))
    expect(namesOf([probed])).toContain('probed:probe-0')
  })

  it('stays put when a corpus case adds an event type that no fold reads', () => {
    const views = [counter({ name: 'a', reads: 'user-said' })]
    const extra = pingCase
    expect(foldKeyOf({ views, corpus: [...FOLD_CASES, extra] })).toBe(foldKeyOf({ views }))
    expect(foldKeyOf({ views: [], corpus: [...FOLD_CASES, extra] })).toBe(foldKeyOf({ views: [] }))
  })

  it('moves when a corpus case adds an event type that a view reads', () => {
    const views = [counter({ name: 'a', reads: 'plugin-ping' })]
    const extra = pingCase
    expect(foldKeyOf({ views, corpus: [...FOLD_CASES, extra] })).not.toBe(foldKeyOf({ views }))
  })

  it('stays put when a view that reads nothing in the corpus joins', () => {
    const idle = counter({ name: 'idle', reads: 'plugin-ping' })
    expect(foldKeyOf({ views: [idle] })).toBe(foldKeyOf({ views: [] }))
  })

  it('takes well under 100 ms', () => {
    const runs = Array.from({ length: 5 }, () => {
      const started = performance.now()
      foldKeyOf({ views: [] })
      return performance.now() - started
    })
    expect(Math.min(...runs)).toBeLessThan(100)
  })
})

describe('the fold corpus', () => {
  const eventTypesOf = (cases: readonly FoldCase[]): Set<string> =>
    new Set(cases.map((each) => each.event.type))

  it('puts every record event type under test', () => {
    const tested = eventTypesOf(FOLD_CASES)
    expect([...RECORD_ONLY_TYPES].filter((type) => !tested.has(type))).toEqual([])
  })

  it('puts every core event type under test, except the retired compaction record', () => {
    const tested = eventTypesOf(FOLD_CASES)
    const missing = Object.keys(CORE_SAMPLES).filter(
      (type) => type !== 'history-compacted' && !tested.has(type),
    )
    expect(missing).toEqual([])
  })

  it('names each case once', () => {
    const names = FOLD_CASES.map((each) => each.name)
    expect(new Set(names).size).toBe(names.length)
  })

  it('has a case that changes the state for the events the folds are built on', () => {
    const contributing = new Set(namesOf([]))
    const required = [
      'user-said',
      'tool-called',
      'tool-result',
      'turn-started',
      'turn-ended',
      'history-rewound',
      'history-summarised',
      'agent-spawned',
      'agent-ended',
      'fact-recorded',
      'input-consumed',
      'background-shell-started',
      'interaction:rewind-then-late-result',
      'interaction:summary-then-prompt',
      'interaction:rotation-then-turn',
      'interaction:spawn-then-end',
    ]
    expect(required.filter((name) => !contributing.has(name))).toEqual([])
  })
})

describe('the host key through the generalised fold', () => {
  it('is the pinned host key, which moves only when a fold or the corpus changes', () => {
    expect(foldKeyOf({ views: [] })).toBe(
      'f9a255b55bfdd5ad2246c0541a39366b0947b4a5dda14de32773d63ba03cda23',
    )
  })
})
