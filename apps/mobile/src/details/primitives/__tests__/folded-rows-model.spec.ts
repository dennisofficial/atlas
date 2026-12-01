import { describe, expect, it } from 'bun:test'

import { foldedRowsOf, foldToggleLabelOf } from '../folded-rows-model'

const rowsOf = (count: number): number[] => Array.from({ length: count }, (_, index) => index)

describe('foldedRowsOf', () => {
  it('shows every row when the list is short', () => {
    expect(foldedRowsOf({ rows: rowsOf(3), expanded: false })).toEqual({
      visible: [0, 1, 2],
      foldable: false,
    })
  })

  it('folds a long list to the first three rows', () => {
    expect(foldedRowsOf({ rows: rowsOf(5), expanded: false })).toEqual({
      visible: [0, 1, 2],
      foldable: true,
    })
  })

  it('keeps the minimum visible rows past three', () => {
    const folded = foldedRowsOf({ rows: rowsOf(6), expanded: false, minVisible: 5 })
    expect(folded.visible).toEqual([0, 1, 2, 3, 4])
    expect(folded.foldable).toBe(true)
  })

  it('does not fold when every row is within the minimum', () => {
    expect(foldedRowsOf({ rows: rowsOf(5), expanded: false, minVisible: 5 }).foldable).toBe(false)
  })

  it('shows all rows once expanded', () => {
    expect(foldedRowsOf({ rows: rowsOf(5), expanded: true })).toEqual({
      visible: [0, 1, 2, 3, 4],
      foldable: true,
    })
  })
})

describe('foldToggleLabelOf', () => {
  it('counts the rows while folded', () => {
    expect(foldToggleLabelOf({ expanded: false, total: 7 })).toBe('Show all (7)')
  })

  it('offers fewer once expanded', () => {
    expect(foldToggleLabelOf({ expanded: true, total: 7 })).toBe('Show fewer')
  })
})
