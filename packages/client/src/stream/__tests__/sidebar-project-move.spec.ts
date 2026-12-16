import { describe, expect, it } from 'bun:test'

import {
  createProjectMoveGate,
  reorderedProjects,
  sidebarProjectMove,
} from '../sidebar-project-move'

const projects = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]

describe('sidebarProjectMove', () => {
  it('gives the project that goes into the vacated slot', () => {
    expect(sidebarProjectMove({ ids: ['a', 'b', 'c'], projectId: 'a', to: 2 })).toEqual({
      projectId: 'a',
      beforeProjectId: null,
    })
    expect(sidebarProjectMove({ ids: ['a', 'b', 'c'], projectId: 'c', to: 0 })).toEqual({
      projectId: 'c',
      beforeProjectId: 'a',
    })
  })

  it('returns null for a move that changes nothing or names no project', () => {
    expect(sidebarProjectMove({ ids: ['a', 'b'], projectId: 'b', to: 1 })).toBeNull()
    expect(sidebarProjectMove({ ids: ['a', 'b'], projectId: 'zz', to: 0 })).toBeNull()
  })

  it('addresses every id even when the move is made from a shorter visible list', () => {
    const move = sidebarProjectMove({ ids: ['a', 'b', 'c', 'd'], projectId: 'd', to: 1 })
    expect(move).toEqual({ projectId: 'd', beforeProjectId: 'b' })
  })
})

describe('reorderedProjects', () => {
  it('returns a new ordered array and keeps every field', () => {
    const reordered = reorderedProjects({
      projects: [
        { id: 'a', name: 'A' },
        { id: 'b', name: 'B' },
        { id: 'c', name: 'C' },
      ],
      move: { projectId: 'a', beforeProjectId: 'c' },
    })
    expect(reordered.map((project) => project.id)).toEqual(['b', 'a', 'c'])
    expect(reordered[1]).toEqual({ id: 'a', name: 'A' })
  })

  it('leaves the order alone when the move names an unknown project', () => {
    expect(
      reorderedProjects({ projects, move: { projectId: 'zz', beforeProjectId: 'a' } }).map(
        (project) => project.id,
      ),
    ).toEqual(['a', 'b', 'c'])
  })
})

describe('createProjectMoveGate', () => {
  it('lets a read through at once while nothing moves', () => {
    const gate = createProjectMoveGate()
    expect(gate.isMoving()).toBe(false)
    expect(gate.requestRefresh()).toBe(true)
  })

  it('holds a read until the last of overlapping moves settles', () => {
    const gate = createProjectMoveGate()
    gate.startMove()
    gate.startMove()
    expect(gate.isMoving()).toBe(true)
    expect(gate.requestRefresh()).toBe(false)
    expect(gate.settleMove()).toBe(false)
    expect(gate.settleMove()).toBe(true)
    expect(gate.isMoving()).toBe(false)
  })

  it('reports a held read once, and nothing when no read was held', () => {
    const gate = createProjectMoveGate()
    gate.startMove()
    gate.settleMove()
    expect(gate.settleMove()).toBe(false)

    gate.startMove()
    gate.requestRefresh()
    expect(gate.requestRefresh()).toBe(false)
    expect(gate.settleMove()).toBe(true)
    expect(gate.settleMove()).toBe(false)
  })
})
