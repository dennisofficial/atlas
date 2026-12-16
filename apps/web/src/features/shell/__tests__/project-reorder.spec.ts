import { describe, expect, it, spyOn } from 'bun:test'
import { QueryClient, QueryObserver } from '@tanstack/react-query'

import type { Project, ProjectMove } from '@dltech/atlas-wire/web'

import { PROJECTS_KEY } from '@/lib/cloud-keys'

import { projectMoveOf, reorderedProjects } from '../project-reorder'
import { moveProjectInCache, requestProjectsRefresh } from '../use-project-reorder'
import { projectOf } from './fixtures'

const idsOf = (projects: readonly Project[]) => projects.map((project) => project.id)

describe('projectMoveOf', () => {
  const visibleIds = ['a', 'b', 'c', 'd']

  it('targets the project after the drop slot when moving down', () => {
    expect(projectMoveOf({ visibleIds, projectId: 'a', to: 2 })).toEqual({
      projectId: 'a',
      beforeProjectId: 'd',
    })
  })

  it('targets the project at the drop slot when moving up', () => {
    expect(projectMoveOf({ visibleIds, projectId: 'd', to: 0 })).toEqual({
      projectId: 'd',
      beforeProjectId: 'a',
    })
  })

  it('moves to the end with a null target', () => {
    expect(projectMoveOf({ visibleIds, projectId: 'b', to: 3 })).toEqual({
      projectId: 'b',
      beforeProjectId: null,
    })
  })

  it('skips a drop on the same slot', () => {
    expect(projectMoveOf({ visibleIds, projectId: 'c', to: 2 })).toBeNull()
  })
})

describe('projectMoveOf during a live projects refresh', () => {
  it('moves the dragged project when a refresh shifted it to another index', () => {
    const visibleIds = ['d', 'a', 'b', 'c']

    expect(projectMoveOf({ visibleIds, projectId: 'a', to: 0 })).toEqual({
      projectId: 'a',
      beforeProjectId: 'd',
    })
  })

  it('never moves whatever now sits at the index the drag started on', () => {
    const visibleIds = ['c', 'b', 'a']

    expect(projectMoveOf({ visibleIds, projectId: 'a', to: 1 })).toEqual({
      projectId: 'a',
      beforeProjectId: 'b',
    })
  })

  it('holds still when the refresh left the dragged project at the drop slot', () => {
    const visibleIds = ['d', 'a', 'b', 'c']

    expect(projectMoveOf({ visibleIds, projectId: 'a', to: 1 })).toBeNull()
  })

  it('drops the move when a refresh removed the dragged project', () => {
    const visibleIds = ['b', 'c', 'd']

    expect(projectMoveOf({ visibleIds, projectId: 'a', to: 2 })).toBeNull()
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

  it('keeps the latest move when the server answers in reverse order', async () => {
    const client = clientWith(['a', 'b', 'c'].map(projectOf))
    const first = Promise.withResolvers<Project[]>()
    const second = Promise.withResolvers<Project[]>()
    const firstMove = moveProjectInCache({
      client,
      move: { projectId: 'c', beforeProjectId: 'a' },
      send: () => first.promise,
      onError: () => {},
    })
    const secondMove = moveProjectInCache({
      client,
      move: { projectId: 'b', beforeProjectId: 'c' },
      send: () => second.promise,
      onError: () => {},
    })
    await Bun.sleep(0)
    expect(cachedIds(client)).toEqual(['b', 'c', 'a'])
    second.resolve(['b', 'c', 'a'].map(projectOf))
    await secondMove
    first.resolve(['c', 'a', 'b'].map(projectOf))
    await firstMove
    expect(cachedIds(client)).toEqual(['b', 'c', 'a'])
  })

  it('keeps a later successful move when an earlier move fails', async () => {
    const client = clientWith(['a', 'b', 'c'].map(projectOf))
    const first = Promise.withResolvers<Project[]>()
    const errors: unknown[] = []
    const firstMove = moveProjectInCache({
      client,
      move: { projectId: 'c', beforeProjectId: 'a' },
      send: () => first.promise,
      onError: (error) => errors.push(error),
    })
    const secondMove = moveProjectInCache({
      client,
      move: { projectId: 'b', beforeProjectId: 'c' },
      send: async () => ['b', 'a', 'c'].map(projectOf),
      onError: (error) => errors.push(error),
    })
    await secondMove
    first.reject(new Error('nope'))
    await firstMove
    expect(cachedIds(client)).toEqual(['b', 'a', 'c'])
    expect(errors).toHaveLength(1)
  })
})

describe('requestProjectsRefresh', () => {
  it('refreshes projects at once when no move is in flight', async () => {
    const client = clientWith(['a', 'b', 'c'].map(projectOf))
    const invalidate = spyOn(client, 'invalidateQueries').mockImplementation(() =>
      Promise.resolve(),
    )
    requestProjectsRefresh(client)
    await Bun.sleep(0)
    expect(invalidate.mock.calls).toHaveLength(1)
  })

  it('defers a refresh until an in-flight move settles', async () => {
    const client = clientWith(['a', 'b', 'c'].map(projectOf))
    const invalidate = spyOn(client, 'invalidateQueries').mockImplementation(() =>
      Promise.resolve(),
    )
    const send = Promise.withResolvers<Project[]>()
    const moving = moveProjectInCache({
      client,
      move,
      send: () => send.promise,
      onError: () => {},
    })
    await Bun.sleep(0)
    requestProjectsRefresh(client)
    expect(invalidate.mock.calls).toHaveLength(0)
    send.resolve(['c', 'a', 'b'].map(projectOf))
    await moving
    await Bun.sleep(0)
    expect(invalidate.mock.calls).toHaveLength(1)
  })

  it('refetches over a pending first read so a newer order is not lost', async () => {
    const client = new QueryClient()
    const first = Promise.withResolvers<{ value: Project[] }>()
    const second = Promise.withResolvers<{ value: Project[] }>()
    let calls = 0
    const queryFn = (): Promise<{ value: Project[] }> => {
      calls += 1
      return calls === 1 ? first.promise : second.promise
    }
    const observer = new QueryObserver(client, {
      queryKey: [PROJECTS_KEY],
      queryFn,
      staleTime: Infinity,
    })
    const unsubscribe = observer.subscribe(() => {})
    await Bun.sleep(0)
    requestProjectsRefresh(client)
    first.resolve({ value: ['a', 'b', 'c'].map(projectOf) })
    await Bun.sleep(0)
    expect(calls).toBe(2)
    second.resolve({ value: ['c', 'a', 'b'].map(projectOf) })
    await Bun.sleep(0)
    expect(cachedIds(client)).toEqual(['c', 'a', 'b'])
    unsubscribe()
  })
})
