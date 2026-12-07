import { describe, expect, it } from 'bun:test'

import { createProjectMoves, MOVE_FAILED } from '../project-moves'
import type { IProjectMove } from '../reorder-math'

interface IPending {
  resolve: (ids: string[]) => void
  reject: () => void
}

const harness = () => {
  const pending: IPending[] = []
  const orders: string[][] = []
  const failures: (string | null)[] = []
  const moves = createProjectMoves({
    save: () =>
      new Promise((resolve, reject) => {
        pending.push({
          resolve: (ids) => resolve(ids.map((id) => ({ id }))),
          reject: () => reject(new Error('rejected')),
        })
      }),
    onOrder: (ids) => orders.push(ids),
    onFailure: (message) => failures.push(message),
  })
  return { moves, pending, orders, failures }
}

const moveOf = (ids: string[]): IProjectMove => ({
  ids,
  projectId: ids[0] ?? '',
  beforeProjectId: null,
})

describe('createProjectMoves', () => {
  it('applies only the latest move when responses arrive in reverse', async () => {
    const { moves, pending, orders } = harness()
    const first = moves.run({ move: moveOf(['b', 'a', 'c']), previous: ['a', 'b', 'c'] })
    const second = moves.run({ move: moveOf(['c', 'b', 'a']), previous: ['b', 'a', 'c'] })
    pending[1]?.resolve(['c', 'b', 'a'])
    await second
    pending[0]?.resolve(['b', 'a', 'c'])
    await first
    expect(orders.at(-1)).toEqual(['c', 'b', 'a'])
  })

  it('ignores an earlier failure once a later move succeeds', async () => {
    const { moves, pending, orders, failures } = harness()
    const first = moves.run({ move: moveOf(['b', 'a', 'c']), previous: ['a', 'b', 'c'] })
    const second = moves.run({ move: moveOf(['c', 'b', 'a']), previous: ['b', 'a', 'c'] })
    pending[0]?.reject()
    await first
    pending[1]?.resolve(['c', 'b', 'a'])
    await second
    expect(orders.at(-1)).toEqual(['c', 'b', 'a'])
    expect(failures).not.toContain(MOVE_FAILED)
  })

  it('reverts and reports when the latest move fails', async () => {
    const { moves, pending, orders, failures } = harness()
    const only = moves.run({ move: moveOf(['b', 'a']), previous: ['a', 'b'] })
    pending[0]?.reject()
    await only
    expect(orders).toEqual([
      ['b', 'a'],
      ['a', 'b'],
    ])
    expect(failures.at(-1)).toBe(MOVE_FAILED)
  })
})
