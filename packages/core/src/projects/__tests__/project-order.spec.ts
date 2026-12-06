import { describe, expect, it } from 'bun:test'

import { moveProjectId } from '../project-order'

const ids = ['a', 'b', 'c', 'd']

describe('moveProjectId', () => {
  it('moves a project before another', () => {
    expect(moveProjectId({ ids, projectId: 'd', beforeProjectId: 'b' })).toEqual([
      'a',
      'd',
      'b',
      'c',
    ])
    expect(moveProjectId({ ids, projectId: 'a', beforeProjectId: 'c' })).toEqual([
      'b',
      'a',
      'c',
      'd',
    ])
  })

  it('moves a project to the end when nothing follows it', () => {
    expect(moveProjectId({ ids, projectId: 'a', beforeProjectId: null })).toEqual([
      'b',
      'c',
      'd',
      'a',
    ])
  })

  it('moves to the end when the following project is not in the list', () => {
    expect(moveProjectId({ ids, projectId: 'b', beforeProjectId: 'zz' })).toEqual([
      'a',
      'c',
      'd',
      'b',
    ])
  })

  it('leaves the order alone for an unknown project or a move before itself', () => {
    expect(moveProjectId({ ids, projectId: 'zz', beforeProjectId: 'a' })).toEqual(ids)
    expect(moveProjectId({ ids, projectId: 'b', beforeProjectId: 'b' })).toEqual(ids)
  })
})
