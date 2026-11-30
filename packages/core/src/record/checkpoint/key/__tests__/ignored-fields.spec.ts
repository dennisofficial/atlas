import { describe, expect, it } from 'bun:test'

import { chainBodies } from '../../__tests__/log-corpus'
import { foldHostState, initialHostState } from '../../host-state'
import { toWire } from '../../wire'
import { ADVANCED_BY_EVERY_EVENT } from '../fold-key'

const PING = { type: 'plugin-ping' } as never

const pathsChangedBy = (count: number): string[] => {
  const folded = foldHostState({
    state: initialHostState,
    events: chainBodies(Array.from({ length: count }, () => PING)),
  })
  const walk = (args: { before: unknown; after: unknown; path: string[] }): string[] => {
    const { before, after, path } = args
    const isRecord = (value: unknown): value is Record<string, unknown> =>
      typeof value === 'object' && value !== null && !Array.isArray(value)
    if (!isRecord(before) || !isRecord(after)) {
      return JSON.stringify(before) === JSON.stringify(after) ? [] : [path.join('.')]
    }
    return [...new Set([...Object.keys(before), ...Object.keys(after)])].flatMap((key) =>
      walk({ before: before[key], after: after[key], path: [...path, key] }),
    )
  }
  return walk({ before: toWire(initialHostState), after: toWire(folded), path: [] })
}

describe('the fields every event advances', () => {
  it('are exactly the fields an event that no fold reads changes', () => {
    const ignored = ADVANCED_BY_EVERY_EVENT.map((path) => path.join('.')).sort()
    expect(pathsChangedBy(3).sort()).toEqual(ignored)
  })

  it('leave no other field changed by one event', () => {
    const ignored = new Set(ADVANCED_BY_EVERY_EVENT.map((path) => path.join('.')))
    expect(pathsChangedBy(1).filter((path) => !ignored.has(path))).toEqual([])
  })
})
