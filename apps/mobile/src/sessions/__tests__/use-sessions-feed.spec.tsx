import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { memorySessionLog } from '@dltech/atlas-client/stream'
import type { SessionSummary } from '@dltech/atlas-protocol'
import { afterAll, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act, useEffect } from 'react'

import { expoRouterMock } from '../../thread/__tests__/react-native-mock'
import { projects, summaryOf } from './session-summary-fixtures'

let rows: readonly SessionSummary[] | undefined
const listeners = new Set<() => void>()
const projectsListeners = new Set<() => void>()
let listedProjects = projects
let listedSessions: readonly SessionSummary[] = []
let projectsLoads = 0
let sessionLoads = 0
let holdSessionLoads = false
let heldLoads: (() => void)[] = []

const holdSessionLoad = (): Promise<void> =>
  new Promise<void>((release) => {
    heldLoads.push(release)
  })

const releaseSessionLoads = async (): Promise<void> => {
  const waiting = heldLoads
  heldLoads = []
  for (const release of waiting) release()
  await Promise.resolve()
}

const push = (next: readonly SessionSummary[]): void => {
  rows = next
  for (const listener of [...listeners]) listener()
}

const pushProjectsChanged = (next: typeof projects): void => {
  listedProjects = next
  for (const listener of [...projectsListeners]) listener()
}

mock.module('expo-router', () => ({
  ...expoRouterMock(),
  router: { push: () => undefined },
  useFocusEffect: (callback: () => void): void => {
    useEffect(callback, [callback])
  },
}))

const api = {}

mock.module('../../auth/auth-provider', () => ({ useAuth: () => ({ api }) }))

mock.module('../../thread/session/session-cache', () => ({
  sessionLog: () => ({
    listSessions: async () => [],
    deleteSession: async () => undefined,
  }),
}))

mock.module('../../thread/session/session-stream', () => ({
  sessionLog: () => memorySessionLog(),
  sessionStream: () => ({
    followSessions: () => ({
      getSnapshot: () => rows,
      subscribe: (listener: () => void) => {
        listeners.add(listener)
        return () => {
          listeners.delete(listener)
        }
      },
      subscribeProjectsChanged: (listener: () => void) => {
        projectsListeners.add(listener)
        return () => {
          projectsListeners.delete(listener)
        }
      },
      close: () => {
        listeners.clear()
        projectsListeners.clear()
      },
    }),
  }),
}))

const loaded = [
  summaryOf({ sessionId: 'ses_1', title: 'Pentester System Design' }),
  summaryOf({ sessionId: 'ses_2', title: 'Christmas Program Setup' }),
]

const reordered = projects.slice(2).concat(projects.slice(0, 2))

mock.module('../load-sessions', () => ({
  loadSessions: async () => {
    sessionLoads += 1
    const fresh = { projects: listedProjects, sessions: listedSessions }
    if (holdSessionLoads) await holdSessionLoad()
    return fresh
  },
  loadProjects: async () => {
    projectsLoads += 1
    return listedProjects
  },
}))

const { useSessions } = await import('../use-sessions')

const copyOf = (source: readonly SessionSummary[]): SessionSummary[] =>
  source.map((entry) => structuredClone(entry))

describe('useSessions across session feed ticks', () => {
  beforeEach(() => {
    rows = undefined
    listeners.clear()
    projectsListeners.clear()
    listedProjects = projects
    listedSessions = loaded
    projectsLoads = 0
    sessionLoads = 0
    holdSessionLoads = false
    heldLoads = []
  })

  beforeAll(() => {
    GlobalRegistrator.register()
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  })

  afterAll(async () => {
    await GlobalRegistrator.unregister()
  })

  const mount = async () => {
    const { createRoot } = await import('react-dom/client')
    let current: ReturnType<typeof useSessions> | null = null
    let renders = 0
    const Probe = () => {
      renders += 1
      current = useSessions()
      return null
    }
    const root = createRoot(document.createElement('div'))
    await act(async () => {
      root.render(<Probe />)
    })
    await act(async () => undefined)
    return {
      partition: () => {
        if (current === null) throw new Error('the sessions hook is not rendered')
        return current.partition
      },
      hook: () => {
        if (current === null) throw new Error('the sessions hook is not rendered')
        return current
      },
      renders: () => renders,
      tick: async (next: readonly SessionSummary[]) => {
        await act(async () => {
          push(next)
        })
      },
      changeProjects: async (next: typeof projects) => {
        await act(async () => {
          pushProjectsChanged(next)
        })
        await act(async () => undefined)
      },
      loads: () => ({ projects: projectsLoads, sessions: sessionLoads }),
      unmount: async () => {
        await act(async () => root.unmount())
      },
    }
  }

  it('keeps the partition when a tick repeats every row field for field', async () => {
    const mounted = await mount()
    await mounted.tick(copyOf(loaded))
    const settled = mounted.partition()
    const renders = mounted.renders()

    await mounted.tick(copyOf(loaded))

    expect(mounted.partition()).toBe(settled)
    expect(mounted.renders()).toBe(renders)
    await mounted.unmount()
  })

  it('rebuilds the partition when a row changed and leaves every row alone when none did', async () => {
    const mounted = await mount()
    await mounted.tick(copyOf(loaded))
    const settled = mounted.partition()

    const changed = copyOf(loaded)
    changed[1] = { ...(changed[1] as SessionSummary), title: 'Christmas Program Setup v2' }
    await mounted.tick(changed)

    expect(mounted.partition()).not.toBe(settled)
    expect(mounted.partition().groups[0]?.sessions[1]?.title).toBe('Christmas Program Setup v2')
    await mounted.unmount()
  })

  it('reloads only projects when the order changes, keeping live session rows', async () => {
    const mounted = await mount()
    await mounted.tick(
      copyOf([
        summaryOf({ sessionId: 'in-neo', projectId: 'neo' }),
        summaryOf({ sessionId: 'in-atlas', projectId: 'atlas', title: 'Pentester System Design' }),
      ]),
    )
    const sessionLoadsBefore = mounted.loads().sessions

    const reordered = projects.slice(2).concat(projects.slice(0, 2))
    await mounted.changeProjects(reordered)

    expect(mounted.loads().sessions).toBe(sessionLoadsBefore)
    expect(mounted.loads().projects).toBe(1)
    expect(mounted.partition().groups.map((group) => group.name)).toEqual(['comp-neo', 'atlas'])
    expect(mounted.partition().groups[1]?.sessions[0]?.title).toBe('Pentester System Design')
    await mounted.unmount()
  })

  it('keeps a live session row that arrived after the projects change was requested', async () => {
    const mounted = await mount()
    await mounted.tick(copyOf(loaded))
    await mounted.changeProjects(reordered)

    const changed = copyOf(loaded)
    changed[0] = { ...(changed[0] as SessionSummary), title: 'Live title' }
    await mounted.tick(changed)

    expect(mounted.partition().groups[0]?.sessions[0]?.title).toBe('Live title')
    await mounted.unmount()
  })

  it('keeps the newer project order when a projects change lands while the first load is in flight', async () => {
    listedSessions = [
      summaryOf({ sessionId: 'in-rcp', projectId: 'rcp', title: 'RCP work' }),
      summaryOf({ sessionId: 'in-atlas', projectId: 'atlas', title: 'Pentester System Design' }),
    ]
    holdSessionLoads = true
    const mounted = await mount()
    await mounted.changeProjects(reordered)

    await act(async () => {
      await releaseSessionLoads()
    })
    await act(async () => undefined)

    expect(mounted.loads().sessions).toBe(1)
    expect(mounted.loads().projects).toBe(1)
    expect(mounted.partition().groups.map((group) => group.name)).toEqual(['RCP', 'atlas'])
    await mounted.unmount()
  })

  it('keeps the newer project order when a delayed reload resolves after a projects change', async () => {
    listedSessions = [
      summaryOf({ sessionId: 'in-rcp', projectId: 'rcp', title: 'RCP work' }),
      summaryOf({ sessionId: 'in-atlas', projectId: 'atlas', title: 'Pentester System Design' }),
    ]
    const mounted = await mount()
    expect(mounted.partition().groups.map((group) => group.name)).toEqual(['atlas', 'RCP'])

    holdSessionLoads = true
    await act(async () => {
      void mounted.hook().reload()
    })
    await mounted.changeProjects(reordered)
    expect(mounted.partition().groups.map((group) => group.name)).toEqual(['RCP', 'atlas'])

    await act(async () => {
      await releaseSessionLoads()
    })
    await act(async () => undefined)

    expect(mounted.partition().groups.map((group) => group.name)).toEqual(['RCP', 'atlas'])
    await mounted.unmount()
  })

  it('keeps the live rows that arrived while a delayed full load was in flight', async () => {
    holdSessionLoads = true
    const mounted = await mount()
    await mounted.tick(copyOf([summaryOf({ sessionId: 'live', title: 'Live title' })]))

    await act(async () => {
      await releaseSessionLoads()
    })
    await act(async () => undefined)

    expect(mounted.partition().groups[0]?.sessions.map((entry) => entry.title)).toEqual([
      'Live title',
    ])
    await mounted.unmount()
  })
})
