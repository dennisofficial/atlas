import { describe, expect, test } from 'bun:test'

import { KeyEvent } from '@opentui/core'

import type { FollowedSessionList } from '@dltech/atlas-client/stream'
import type { StreamSessionRow } from '@dltech/atlas-protocol'

import { shownGroups } from '../../ui/threads-model'
import {
  deferred,
  mountProbe,
  type Deferred,
} from '../../ui/hooks/__tests__/mention-reader-fixture'
import type { ProjectChoice } from '../../ui/project-prompt-model'
import {
  useSessionList,
  type SessionListControl,
  type SessionProjectsPort,
} from '../use-session-list'

const BETA: ProjectChoice = {
  id: 'beta',
  name: 'Beta project',
  repo: null,
  updatedAt: '2026-11-01T00:00:00.000Z',
}
const ALPHA: ProjectChoice = {
  id: 'alpha',
  name: 'Alpha project',
  repo: null,
  updatedAt: '2026-11-01T00:00:00.000Z',
}
const GAMMA: ProjectChoice = {
  id: 'gamma',
  name: 'Gamma project',
  repo: null,
  updatedAt: '2026-11-01T00:00:00.000Z',
}

const rowOf = (args: { sessionId: string; projectId: string }): StreamSessionRow => ({
  sessionId: args.sessionId,
  projectId: args.projectId,
  title: args.sessionId,
  naming: false,
  mainThreadId: 'thread-1',
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
  archivedAt: null,
  model: { ref: 'claude-sonnet-4-5', effort: 'high', fast: false },
})

type ScriptedProjects = SessionProjectsPort & {
  pendingLists: Deferred<readonly ProjectChoice[]>[]
  pendingMoves: Deferred<readonly ProjectChoice[]>[]
}

const scriptedProjects = (): ScriptedProjects => {
  const pendingLists: Deferred<readonly ProjectChoice[]>[] = []
  const pendingMoves: Deferred<readonly ProjectChoice[]>[] = []
  return {
    pendingLists,
    pendingMoves,
    listProjects: () => {
      const asked = deferred<readonly ProjectChoice[]>()
      pendingLists.push(asked)
      return asked.promise
    },
    moveProject: () => {
      const asked = deferred<readonly ProjectChoice[]>()
      pendingMoves.push(asked)
      return asked.promise
    },
  }
}

const shiftArrowKey = (name: 'up' | 'down'): KeyEvent =>
  new KeyEvent({
    name,
    ctrl: false,
    meta: false,
    shift: true,
    option: false,
    sequence: '',
    number: false,
    raw: '',
    eventType: 'press',
    source: 'raw',
  })

const shiftArrow = (name: 'up' | 'down') => () => list().handleKey(shiftArrowKey(name))

type Probe = { list: SessionListControl | null; problems: string[] }

const probe: Probe = { list: null, problems: [] }

type ProjectFeed = FollowedSessionList & { fireProjectsChanged: () => void }

const projectFeed = (rows: () => readonly StreamSessionRow[]): ProjectFeed => {
  const listeners = new Set<() => void>()
  return {
    getSnapshot: () => rows(),
    subscribe: () => () => undefined,
    subscribeProjectsChanged: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    close: () => undefined,
    fireProjectsChanged: () => {
      for (const listener of listeners) listener()
    },
  }
}

const mounted = async (follow: () => FollowedSessionList, projects: SessionProjectsPort) => {
  probe.list = null
  probe.problems = []

  function Harness(): React.ReactNode {
    probe.list = useSessionList({
      follow,
      onPick: () => undefined,
      now: () => Date.parse('2026-11-20T00:00:00.000Z'),
      projects,
      onProblem: (reason) => probe.problems.push(reason),
    })
    return <text>{probe.list.state.rows.length}</text>
  }

  return mountProbe({ render: () => <Harness />, props: {} })
}

const list = (): SessionListControl => {
  if (probe.list === null) throw new Error('the probe never mounted')
  return probe.list
}

const groupOrder = (): string[] => shownGroups(list().state).map((group) => group.key)

const mount = async () => {
  const rows = [
    rowOf({ sessionId: 'session-b', projectId: 'beta' }),
    rowOf({ sessionId: 'session-a', projectId: 'alpha' }),
    rowOf({ sessionId: 'session-g', projectId: 'gamma' }),
  ]
  const feed = projectFeed(() => rows)
  const projects = scriptedProjects()
  const harness = await mounted(() => feed, projects)
  await harness.act(() => list().handleProjectsShown())
  await harness.act(() => projects.pendingLists.shift()?.resolve([BETA, ALPHA, GAMMA]))
  return { projects, feed, act: harness.act, done: harness.done }
}

describe('projects changed while the list is open', () => {
  test('a live change reads the projects again and reorders the groups', async () => {
    const harness = await mount()
    try {
      expect(groupOrder()).toEqual(['beta', 'alpha', 'gamma'])

      await harness.act(() => harness.feed.fireProjectsChanged())
      expect(harness.projects.pendingLists).toHaveLength(1)
      await harness.act(() => harness.projects.pendingLists.shift()?.resolve([GAMMA, BETA, ALPHA]))

      expect(groupOrder()).toEqual(['gamma', 'beta', 'alpha'])
    } finally {
      await harness.done()
    }
  })

  test('a live change while a move runs waits for the move to settle', async () => {
    const harness = await mount()
    try {
      await harness.act(shiftArrow('down'))
      await harness.act(() => harness.feed.fireProjectsChanged())
      expect(harness.projects.pendingLists).toHaveLength(0)
      expect(groupOrder()).toEqual(['alpha', 'beta', 'gamma'])

      await harness.act(() => harness.projects.pendingMoves.shift()?.resolve([ALPHA, BETA, GAMMA]))
      expect(harness.projects.pendingLists).toHaveLength(1)
      await harness.act(() => harness.projects.pendingLists.shift()?.resolve([ALPHA, GAMMA, BETA]))

      expect(groupOrder()).toEqual(['alpha', 'gamma', 'beta'])
    } finally {
      await harness.done()
    }
  })

  test('an answer that arrives after a newer live change does not overwrite it', async () => {
    const harness = await mount()
    try {
      await harness.act(() => harness.feed.fireProjectsChanged())
      await harness.act(() => harness.feed.fireProjectsChanged())
      const [first, second] = harness.projects.pendingLists
      await harness.act(() => second?.resolve([GAMMA, ALPHA, BETA]))
      await harness.act(() => first?.resolve([BETA, ALPHA, GAMMA]))

      expect(groupOrder()).toEqual(['gamma', 'alpha', 'beta'])
    } finally {
      await harness.done()
    }
  })
})
