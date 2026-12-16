import { describe, expect, it } from 'bun:test'

import {
  dampingRatioOf,
  dropIndexOf,
  movedPositionsOf,
  orderedProjectsOf,
  positionsOf,
  PRESS_SPRING,
  projectMoveOf,
  RELEASE_SPRING,
  SHIFT_SPRING,
} from '../reorder-math'

const ROW = 56

describe('dropIndexOf', () => {
  it('rounds the drag distance to whole rows from the start index', () => {
    expect(dropIndexOf({ from: 1, translationY: 0, rowHeight: ROW, count: 4 })).toBe(1)
    expect(dropIndexOf({ from: 1, translationY: ROW * 0.6, rowHeight: ROW, count: 4 })).toBe(2)
    expect(dropIndexOf({ from: 1, translationY: -ROW * 0.4, rowHeight: ROW, count: 4 })).toBe(1)
  })

  it('clamps to the first and last row', () => {
    expect(dropIndexOf({ from: 0, translationY: -ROW * 3, rowHeight: ROW, count: 4 })).toBe(0)
    expect(dropIndexOf({ from: 2, translationY: ROW * 9, rowHeight: ROW, count: 4 })).toBe(3)
  })
})

describe('movedPositionsOf', () => {
  it('moves one id and renumbers the rest', () => {
    const positions = positionsOf(['a', 'b', 'c', 'd'])
    expect(movedPositionsOf({ positions, id: 'a', to: 2 })).toEqual({ b: 0, c: 1, a: 2, d: 3 })
    expect(movedPositionsOf({ positions, id: 'd', to: 0 })).toEqual({ d: 0, a: 1, b: 2, c: 3 })
  })
})

describe('projectMoveOf', () => {
  const ids = ['a', 'b', 'c', 'd']

  it('names the project it lands before', () => {
    expect(projectMoveOf({ ids, projectId: 'a', to: 2 })).toEqual({
      ids: ['b', 'c', 'a', 'd'],
      projectId: 'a',
      beforeProjectId: 'd',
    })
    expect(projectMoveOf({ ids, projectId: 'd', to: 1 })).toEqual({
      ids: ['a', 'd', 'b', 'c'],
      projectId: 'd',
      beforeProjectId: 'b',
    })
  })

  it('moves to the end with no project after it', () => {
    expect(projectMoveOf({ ids, projectId: 'b', to: 3 })).toEqual({
      ids: ['a', 'c', 'd', 'b'],
      projectId: 'b',
      beforeProjectId: null,
    })
  })

  it('makes no move for a drop in place or an unknown project', () => {
    expect(projectMoveOf({ ids, projectId: 'c', to: 2 })).toBeNull()
    expect(projectMoveOf({ ids, projectId: 'zz', to: 0 })).toBeNull()
  })
})

describe('orderedProjectsOf', () => {
  const projects = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]

  it('keeps the API order until a local order exists', () => {
    expect(orderedProjectsOf({ projects, order: null }).map((item) => item.id)).toEqual([
      'a',
      'b',
      'c',
    ])
  })

  it('follows the local order and keeps new projects after it', () => {
    expect(
      orderedProjectsOf({ projects, order: ['c', 'a', 'gone'] }).map((item) => item.id),
    ).toEqual(['c', 'a', 'b'])
  })
})

describe('reorder springs', () => {
  it('presses and shifts near-critically and releases with a light settle', () => {
    expect(dampingRatioOf(PRESS_SPRING)).toBeCloseTo(0.9, 1)
    expect(dampingRatioOf(SHIFT_SPRING)).toBeGreaterThan(0.9)
    expect(dampingRatioOf(RELEASE_SPRING)).toBeCloseTo(0.6, 1)
  })
})
