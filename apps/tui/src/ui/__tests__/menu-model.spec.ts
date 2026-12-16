import { describe, expect, it } from 'bun:test'

import { menuWindow } from '../menu-model'

describe('menuWindow', () => {
  const entries = ['a', 'b', 'c', 'd', 'e']

  it('shows the entire list when it fits', () => {
    expect(menuWindow({ entries, index: 0, rows: 8 })).toEqual({ start: 0, visible: entries })
  })

  it('holds the first page until the selection leaves it', () => {
    expect(menuWindow({ entries, index: 1, rows: 2 })).toEqual({ start: 0, visible: ['a', 'b'] })
  })

  it('keeps a full window at the end of the list', () => {
    expect(menuWindow({ entries, index: 4, rows: 3 })).toEqual({
      start: 2,
      visible: ['c', 'd', 'e'],
    })
  })

  it('shows one row even at zero height', () => {
    expect(menuWindow({ entries, index: 0, rows: 0 })).toEqual({ start: 0, visible: ['a'] })
  })
})
