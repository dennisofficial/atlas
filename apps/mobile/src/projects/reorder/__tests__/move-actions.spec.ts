import { describe, expect, it } from 'bun:test'

import { EMoveAction, moveActionsOf, moveTargetOf } from '../move-actions'

const labelsOf = (args: { index: number; count: number }) =>
  moveActionsOf(args).map(({ label }) => label)

describe('moving a row without a drag', () => {
  it('offers only the moves that the place allows', () => {
    expect(labelsOf({ index: 0, count: 3 })).toEqual(['Move down'])
    expect(labelsOf({ index: 1, count: 3 })).toEqual(['Move up', 'Move down'])
    expect(labelsOf({ index: 2, count: 3 })).toEqual(['Move up'])
    expect(labelsOf({ index: 0, count: 1 })).toEqual([])
  })

  it('goes one place, and never past an end', () => {
    expect(moveTargetOf({ index: 1, count: 3, action: EMoveAction.Up })).toBe(0)
    expect(moveTargetOf({ index: 1, count: 3, action: EMoveAction.Down })).toBe(2)
    expect(moveTargetOf({ index: 0, count: 3, action: EMoveAction.Up })).toBeUndefined()
    expect(moveTargetOf({ index: 1, count: 3, action: 'activate' })).toBeUndefined()
  })
})
