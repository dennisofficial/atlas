import { describe, expect, test } from 'bun:test'

import { reorderedProjects } from '@dltech/atlas-client/stream'

import { EProjectStep, projectMoveOf, projectStepOf } from '../project-reorder'

describe('projectStepOf', () => {
  test('maps shift+up and shift+down to a project step', () => {
    expect(projectStepOf({ name: 'up', shift: true })).toBe(EProjectStep.Up)
    expect(projectStepOf({ name: 'down', shift: true })).toBe(EProjectStep.Down)
  })

  test('leaves plain arrows and other shifted keys to the list', () => {
    expect(projectStepOf({ name: 'up', shift: false })).toBeNull()
    expect(projectStepOf({ name: 'down', shift: false })).toBeNull()
    expect(projectStepOf({ name: 'left', shift: true })).toBeNull()
  })
})

describe('projectMoveOf', () => {
  const projectIds = ['a', 'hidden', 'b', 'c', 'tail']
  const shownProjectIds = ['a', 'b', 'c']

  test('moves up before the shown project above', () => {
    expect(
      projectMoveOf({ projectIds, shownProjectIds, projectId: 'c', step: EProjectStep.Up }),
    ).toEqual({ projectId: 'c', beforeProjectId: 'b' })
  })

  test('moves down past the shown project below, keeping hidden projects in place', () => {
    expect(
      projectMoveOf({ projectIds, shownProjectIds, projectId: 'a', step: EProjectStep.Down }),
    ).toEqual({ projectId: 'a', beforeProjectId: 'c' })
    expect(
      projectMoveOf({ projectIds, shownProjectIds, projectId: 'b', step: EProjectStep.Down }),
    ).toEqual({ projectId: 'b', beforeProjectId: 'tail' })
  })

  test('moves to the end when the project below is last', () => {
    expect(
      projectMoveOf({
        projectIds: ['a', 'b'],
        shownProjectIds: ['a', 'b'],
        projectId: 'a',
        step: EProjectStep.Down,
      }),
    ).toEqual({ projectId: 'a', beforeProjectId: null })
  })

  test('does nothing at the edges or for a project not shown', () => {
    expect(
      projectMoveOf({ projectIds, shownProjectIds, projectId: 'a', step: EProjectStep.Up }),
    ).toBeNull()
    expect(
      projectMoveOf({ projectIds, shownProjectIds, projectId: 'c', step: EProjectStep.Down }),
    ).toBeNull()
    expect(
      projectMoveOf({ projectIds, shownProjectIds, projectId: 'hidden', step: EProjectStep.Up }),
    ).toBeNull()
  })
})

describe('reorderedProjects', () => {
  test('applies a keyboard move to the full project list', () => {
    const projects = [
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B' },
      { id: 'c', name: 'C' },
    ]

    expect(
      reorderedProjects({ projects, move: { projectId: 'c', beforeProjectId: 'a' } }).map(
        (project) => project.id,
      ),
    ).toEqual(['c', 'a', 'b'])
  })
})
