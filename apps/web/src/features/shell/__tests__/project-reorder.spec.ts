import { describe, expect, it } from 'bun:test'
import { QueryClient } from '@tanstack/react-query'

import type { Project, ProjectMove } from '@dltech/atlas-wire/web'

import { PROJECTS_KEY } from '@/lib/cloud-keys'

import { projectMoveOf, reorderedProjects } from '../project-reorder'
import { moveProjectInCache } from '../use-project-reorder'
import { projectOf } from './fixtures'

const idsOf = (projects: readonly Project[]) => projects.map((project) => project.id)

describe('projectMoveOf', () => {
  const visibleIds = ['a', 'b', 'c', 'd']

  it('targets the project after the drop slot when moving down', () => {
    expect(projectMoveOf({ visibleIds, from: 0, to: 2 })).toEqual({
      projectId: 'a',
      beforeProjectId: 'd',
    })
  })

  it('targets the project at the drop slot when moving up', () => {
    expect(projectMoveOf({ visibleIds, from: 3, to: 0 })).toEqual({
      projectId: 'd',
      beforeProjectId: 'a',
    })
  })

  it('moves to the end with a null target', () => {
    expect(projectMoveOf({ visibleIds, from: 1, to: 3 })).toEqual({
      projectId: 'b',
      beforeProjectId: null,
    })
  })

  it('skips a drop on the same slot', () => {
    expect(projectMoveOf({ visibleIds, from: 2, to: 2 })).toBeNull()
  })
})

describe('reorderedProjects', () => {
  it('keeps hidden projects in place around the moved one', () => {
    const projects = ['a', 'hidden', 'b', 'c'].map(projectOf)
    expect(
      idsOf(reorderedProjects({ projects, move: { projectId: 'c', beforeProjectId: 'a' } })),
    ).toEqual(['c', 'a', 'hidden', 'b'])
  })
})

const clientWith = (projects: Project[]) => {
  const client = new QueryClient()
  client.setQueryData([PROJECTS_KEY], { value: projects })
  return client
}

const cachedIds = (client: QueryClient) =>
  idsOf(client.getQueryData<{ value: Project[] }>([PROJECTS_KEY])?.value ?? [])

const move: ProjectMove = { projectId: 'c', beforeProjectId: 'a' }

describe('moveProjectInCache', () => {
  it('reorders the cache before the server answers, then keeps the server list', async () => {
    const client = clientWith(['a', 'b', 'c'].map(projectOf))
    let seenDuringSend: string[] = []
    await moveProjectInCache({
      client,
      move,
      send: async () => {
        seenDuringSend = cachedIds(client)
        return ['c', 'b', 'a'].map(projectOf)
      },
      onError: () => {},
    })
    expect(seenDuringSend).toEqual(['c', 'a', 'b'])
    expect(cachedIds(client)).toEqual(['c', 'b', 'a'])
  })

  it('rolls back and reports when the server refuses', async () => {
    const client = clientWith(['a', 'b', 'c'].map(projectOf))
    const errors: unknown[] = []
    await moveProjectInCache({
      client,
      move,
      send: () => Promise.reject(new Error('nope')),
      onError: (error) => errors.push(error),
    })
    expect(cachedIds(client)).toEqual(['a', 'b', 'c'])
    expect(errors).toHaveLength(1)
  })
})
