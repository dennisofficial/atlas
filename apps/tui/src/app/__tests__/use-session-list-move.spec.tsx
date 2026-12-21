import { KeyEvent } from '@opentui/core'
import { describe, expect, test } from 'bun:test'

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
import { fakeSessionClient } from './fake-session-client'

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

const shiftArrow = (name: 'up' | 'down'): KeyEvent =>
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

type Probe = { list: SessionListControl | null; problems: string[] }

const probe: Probe = { list: null, problems: [] }

type HarnessProps = { follow: () => FollowedSessionList; projects: SessionProjectsPort }

function Harness(props: HarnessProps): React.ReactNode {
  probe.list = useSessionList({
    follow: props.follow,
    onPick: () => undefined,
    now: () => Date.parse('2026-11-20T00:00:00.000Z'),
    projects: props.projects,
    onProblem: (reason) => probe.problems.push(reason),
  })
  return <text>{probe.list.state.rows.length}</text>
}

const list = (): SessionListControl => {
  if (probe.list === null) throw new Error('the probe never mounted')
  return probe.list
}

const groupOrder = (): string[] => shownGroups(list().state).map((group) => group.key)

const mount = async () => {
  probe.list = null
  probe.problems = []
  const client = fakeSessionClient({ onAuthLost: () => undefined })
  const projects = scriptedProjects()
  const follow = () => client.connection.followSessions()
  const harness = await mountProbe({
    render: (props: HarnessProps) => <Harness {...props} />,
    props: { follow, projects },
  })
  await harness.act(() => {
    client.pushRows([
      rowOf({ sessionId: 'session-b', projectId: 'beta' }),
      rowOf({ sessionId: 'session-a', projectId: 'alpha' }),
      rowOf({ sessionId: 'session-g', projectId: 'gamma' }),
    ])
  })
  await harness.act(() => list().handleProjectsShown())
  await harness.act(() => {
    for (const asked of projects.pendingLists.splice(0)) asked.resolve([BETA, ALPHA, GAMMA])
  })
  return { projects, act: harness.act, done: harness.done }
}

const pressing = (key: KeyEvent) => () => list().handleKey(key)

describe('moving a project in the session list', () => {
  test('a failed move restores the order it replaced and reports the error', async () => {
    const mounted = await mount()
    try {
      expect(groupOrder()).toEqual(['beta', 'alpha', 'gamma'])

      await mounted.act(pressing(shiftArrow('down')))
      expect(groupOrder()).toEqual(['alpha', 'beta', 'gamma'])

      await mounted.act(() => mounted.projects.pendingMoves.shift()?.reject(new Error('offline')))
      expect(groupOrder()).toEqual(['beta', 'alpha', 'gamma'])
      expect(probe.problems).toEqual(['could not move the project'])

      await mounted.act(() => mounted.projects.pendingLists.shift()?.reject(new Error('offline')))
      expect(groupOrder()).toEqual(['beta', 'alpha', 'gamma'])
    } finally {
      await mounted.done()
    }
  })

  test('a stale move answering last does not undo the newer move', async () => {
    const mounted = await mount()
    try {
      await mounted.act(pressing(shiftArrow('down')))
      await mounted.act(pressing(shiftArrow('down')))
      expect(groupOrder()).toEqual(['alpha', 'gamma', 'beta'])

      const [first, second] = mounted.projects.pendingMoves
      await mounted.act(() => second?.resolve([ALPHA, GAMMA, BETA]))
      await mounted.act(() => first?.resolve([ALPHA, BETA, GAMMA]))
      expect(groupOrder()).toEqual(['alpha', 'gamma', 'beta'])
    } finally {
      await mounted.done()
    }
  })

  test('a stale move failing last neither rolls back nor reports', async () => {
    const mounted = await mount()
    try {
      await mounted.act(pressing(shiftArrow('down')))
      await mounted.act(pressing(shiftArrow('down')))

      const [first, second] = mounted.projects.pendingMoves
      await mounted.act(() => second?.resolve([ALPHA, GAMMA, BETA]))
      await mounted.act(() => first?.reject(new Error('offline')))
      expect(groupOrder()).toEqual(['alpha', 'gamma', 'beta'])
      expect(probe.problems).toEqual([])
    } finally {
      await mounted.done()
    }
  })
})
