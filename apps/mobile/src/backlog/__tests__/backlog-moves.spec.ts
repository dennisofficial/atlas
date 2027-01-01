import { EBacklogRefusal } from '@dltech/atlas-core'
import type { BacklogItemSummary, BacklogOutcome } from '@dltech/atlas-protocol'
import { describe, expect, it } from 'bun:test'

import {
  BACKLOG_MOVE_FAILED,
  createBacklogMoves,
  type TSaveBacklogMove,
} from '../reorder/backlog-moves'
import { itemOf } from './backlog-fixtures'

const items = [itemOf({ number: 1 }), itemOf({ number: 2 }), itemOf({ number: 3 })]

const setup = (save: TSaveBacklogMove) => {
  const orders: number[][] = []
  const failures: (string | null)[] = []
  const moves = createBacklogMoves({
    save,
    onOrder: (next: readonly BacklogItemSummary[]) => orders.push(next.map((item) => item.number)),
    onFailure: (message) => failures.push(message),
  })
  return { moves, orders, failures }
}

const accepted: BacklogOutcome = { ok: true, item: itemOf() }

describe('reordering the backlog', () => {
  it('shows the new order at once and saves the place', async () => {
    const saved: unknown[] = []
    const { moves, orders } = setup(async (move) => {
      saved.push(move)
      return accepted
    })
    await moves.run({ items, number: 3, to: 0 })
    expect(orders).toEqual([[3, 1, 2]])
    expect(saved).toEqual([{ number: 3, place: { before: 1 } }])
  })

  it('puts the order back with the words of the server when it refuses', async () => {
    const { moves, orders, failures } = setup(async () => ({
      ok: false,
      refusal: EBacklogRefusal.Closed,
      message: 'The item is closed.',
      holder: null,
      item: itemOf(),
    }))
    await moves.run({ items, number: 1, to: 2 })
    expect(orders).toEqual([
      [2, 3, 1],
      [1, 2, 3],
    ])
    expect(failures.at(-1)).toBe('The item is closed.')
  })

  it('puts the order back when the save fails', async () => {
    const { moves, orders, failures } = setup(async () => {
      throw new Error('offline')
    })
    await moves.run({ items, number: 2, to: 0 })
    expect(orders.at(-1)).toEqual([1, 2, 3])
    expect(failures.at(-1)).toBe(BACKLOG_MOVE_FAILED)
  })

  it('saves nothing when the item stays where it was', async () => {
    const saved: unknown[] = []
    const { moves, orders } = setup(async (move) => {
      saved.push(move)
      return accepted
    })
    await moves.run({ items, number: 2, to: 1 })
    expect(saved).toEqual([])
    expect(orders).toEqual([])
  })
})
