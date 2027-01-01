import { backlogGroupsOf, movedItems } from '@dltech/atlas-client/backlog'
import { pickerChoices } from '@dltech/atlas-client/settings'
import { EBacklogState } from '@dltech/atlas-core'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'

import { DECISION, itemOf } from './backlog-fixtures'

const MISSING_IN_HERMES = ['toSorted', 'toSpliced'] as const

describe('shared logic on the iOS engine', () => {
  const kept = MISSING_IN_HERMES.map((name) => ({
    name,
    descriptor: Object.getOwnPropertyDescriptor(Array.prototype, name)!,
  }))

  beforeAll(() => {
    for (const { name } of kept) Reflect.deleteProperty(Array.prototype, name)
  })

  afterAll(() => {
    for (const { name, descriptor } of kept)
      Object.defineProperty(Array.prototype, name, descriptor)
  })

  it('groups the items with the oldest question first', () => {
    const asked = (number: number, askedAt: string) =>
      itemOf({
        number,
        state: EBacklogState.NeedsDecision,
        decision: { ...DECISION, askedAt },
      })
    const groups = backlogGroupsOf([
      asked(1, '2026-12-31T00:00:00.000Z'),
      asked(2, '2026-12-01T00:00:00.000Z'),
    ])
    expect(groups[0]?.items.map((item) => item.number)).toEqual([2, 1])
  })

  it('ranks the paths of the access file picker', () => {
    expect(pickerChoices({ entries: [], query: '' })).toEqual([])
  })

  it('moves an item before another one', () => {
    const moved = movedItems({
      items: [itemOf({ number: 1 }), itemOf({ number: 2 }), itemOf({ number: 3 })],
      move: { number: 3, place: { before: 2 } },
    })
    expect(moved.map((item) => item.number)).toEqual([1, 3, 2])
  })
})
