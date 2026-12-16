import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act, useState } from 'react'

import { EResourceState } from '../../../settings/api-resource-state'
import { notifyProjectsChanged } from '../../../sessions/projects-change'

type TPendingMove = {
  resolve: (projects: readonly { id: string }[]) => void
  reject: () => void
}

let listedProjects = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
let setListedProjects: (projects: { id: string }[]) => void = () => undefined
let reloads = 0
let savedMoves: { projectId: string; beforeProjectId: string | null }[] = []
const pending: TPendingMove[] = []

mock.module('../../../auth/auth-provider', () => ({
  useAuth: () => ({
    api: {
      projects: {
        move: {
          mutate: (move: { projectId: string; beforeProjectId: string | null }) => {
            savedMoves.push(move)
            return new Promise((resolve, reject) => {
              pending.push({
                resolve: (projects) => resolve(projects),
                reject: () => reject(new Error('rejected')),
              })
            })
          },
        },
      },
    },
  }),
}))

mock.module('../../use-projects', () => ({
  useProjectsResource: () => {
    const [projects, setProjects] = useState(listedProjects)
    setListedProjects = setProjects
    return {
      projects,
      state: EResourceState.Ready,
      reload: () => {
        reloads += 1
      },
    }
  },
}))

const { useProjectOrder } = await import('../use-project-order')

type TOrder = ReturnType<typeof useProjectOrder>

describe('useProjectOrder live projects changes', () => {
  beforeAll(() => {
    GlobalRegistrator.register()
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  })

  afterAll(async () => {
    await GlobalRegistrator.unregister()
  })

  beforeEach(() => {
    listedProjects = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
    reloads = 0
    savedMoves = []
    pending.length = 0
  })

  const mount = async () => {
    const { createRoot } = await import('react-dom/client')
    let order: TOrder | null = null
    const Probe = () => {
      order = useProjectOrder()
      return null
    }
    const root = createRoot(document.createElement('div'))
    await act(async () => {
      root.render(<Probe />)
    })
    return {
      order: () => {
        if (order === null) throw new Error('the project order hook is not rendered')
        return order
      },
      unmount: async () => {
        await act(async () => root.unmount())
      },
    }
  }

  it('moves the lifted project by id even after a live change reorders underneath', async () => {
    const mounted = await mount()
    await act(async () => notifyProjectsChanged())
    await act(async () => setListedProjects([{ id: 'b' }, { id: 'a' }, { id: 'c' }]))
    expect(mounted.order().projects.map((project) => project.id)).toEqual(['b', 'a', 'c'])

    let moving: Promise<void> = Promise.resolve()
    await act(async () => {
      moving = mounted.order().handleMove({ projectId: 'a', to: 0 })
    })
    expect(savedMoves.map((move) => move.projectId)).not.toContain('b')
    expect(savedMoves[0]).toEqual({ projectId: 'a', beforeProjectId: 'b' })

    pending[0]?.resolve([{ id: 'a' }, { id: 'b' }, { id: 'c' }])
    await act(async () => {
      await moving
    })
    expect(mounted.order().projects.map((project) => project.id)).toEqual(['a', 'b', 'c'])
    await mounted.unmount()
  })

  it('makes no move and does not stick when the lifted project is gone at drop', async () => {
    const mounted = await mount()
    await act(async () => notifyProjectsChanged())
    await act(async () => setListedProjects([{ id: 'b' }, { id: 'c' }]))

    await act(async () => {
      await mounted.order().handleMove({ projectId: 'a', to: 1 })
    })
    expect(savedMoves).toEqual([])
    await act(async () => notifyProjectsChanged())
    expect(reloads).toBe(2)
    await mounted.unmount()
  })

  it('reloads projects when a live change lands and nobody is moving', async () => {
    const mounted = await mount()
    await act(async () => notifyProjectsChanged())
    expect(reloads).toBe(1)
    await mounted.unmount()
  })

  it('defers a live change until the optimistic move settles, then reloads', async () => {
    const mounted = await mount()
    let moving: Promise<void> = Promise.resolve()
    await act(async () => {
      moving = mounted.order().handleMove({ projectId: 'a', to: 2 })
    })
    expect(savedMoves[0]).toEqual({ projectId: 'a', beforeProjectId: null })

    await act(async () => notifyProjectsChanged())
    expect(reloads).toBe(0)

    pending[0]?.resolve([{ id: 'b' }, { id: 'c' }, { id: 'a' }])
    await act(async () => {
      await moving
    })
    expect(reloads).toBe(1)
    expect(mounted.order().projects.map((project) => project.id)).toEqual(['b', 'c', 'a'])
    await mounted.unmount()
  })

  it('adopts the server order when the reloaded projects arrive', async () => {
    const mounted = await mount()
    let moving: Promise<void> = Promise.resolve()
    await act(async () => {
      moving = mounted.order().handleMove({ projectId: 'a', to: 2 })
    })
    pending[0]?.resolve([{ id: 'b' }, { id: 'c' }, { id: 'a' }])
    await act(async () => {
      await moving
    })
    expect(mounted.order().projects.map((project) => project.id)).toEqual(['b', 'c', 'a'])

    await act(async () => notifyProjectsChanged())
    await act(async () => setListedProjects([{ id: 'c' }, { id: 'b' }, { id: 'a' }]))
    expect(mounted.order().projects.map((project) => project.id)).toEqual(['c', 'b', 'a'])
    await mounted.unmount()
  })

  it('stops listening once the screen closes', async () => {
    const mounted = await mount()
    await mounted.unmount()
    await act(async () => notifyProjectsChanged())
    expect(reloads).toBe(0)
  })

  it('does not let a reload that started before a move clear the move', async () => {
    const mounted = await mount()
    let moving: Promise<void> = Promise.resolve()
    await act(async () => notifyProjectsChanged())
    await act(async () => {
      moving = mounted.order().handleMove({ projectId: 'a', to: 2 })
    })
    await act(async () => setListedProjects([{ id: 'c' }, { id: 'a' }, { id: 'b' }]))
    expect(mounted.order().projects.map((project) => project.id)).toEqual(['b', 'c', 'a'])

    pending[0]?.resolve([{ id: 'b' }, { id: 'c' }, { id: 'a' }])
    await act(async () => {
      await moving
    })
    expect(reloads).toBe(1)
    expect(mounted.order().projects.map((project) => project.id)).toEqual(['b', 'c', 'a'])
    await mounted.unmount()
  })
})
