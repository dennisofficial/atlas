import { describe, expect, test } from 'bun:test'
import { searchKeyAction } from '../navigation'

const directory = (key: string, active: number, count = 3) =>
  searchKeyAction({ key, count, active, variant: 'directory' })

describe('searchKeyAction', () => {
  test('moves down and wraps', () => {
    expect(directory('ArrowDown', 0)).toEqual({ type: 'move', index: 1 })
    expect(directory('ArrowDown', 2)).toEqual({ type: 'move', index: 0 })
  })

  test('moves up and wraps', () => {
    expect(directory('ArrowUp', 2)).toEqual({ type: 'move', index: 1 })
    expect(directory('ArrowUp', 0)).toEqual({ type: 'move', index: 2 })
  })

  test('opens the first result when nothing is selected', () => {
    expect(directory('Enter', -1)).toEqual({ type: 'open', index: 0 })
  })

  test('opens the selected result', () => {
    expect(directory('Enter', 2)).toEqual({ type: 'open', index: 2 })
  })

  test('clears the field only on the directory', () => {
    expect(directory('Escape', 0)).toEqual({ type: 'clear' })
    expect(searchKeyAction({ key: 'Escape', count: 3, active: 0, variant: 'dialog' })).toEqual({
      type: 'none',
    })
  })

  test('does nothing when there are no results', () => {
    expect(directory('ArrowDown', -1, 0)).toEqual({ type: 'none' })
    expect(directory('Enter', -1, 0)).toEqual({ type: 'none' })
  })

  test('ignores ordinary keys', () => {
    expect(directory('a', 0)).toEqual({ type: 'none' })
  })
})
