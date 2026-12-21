import { KeyEvent } from '@opentui/core'
import { describe, expect, test } from 'bun:test'

import { ERepoTracking, type RepoTrackingWireEntry } from '@dltech/atlas-core'
import type { StreamSessionRow } from '@dltech/atlas-protocol'

import { EThreadFocus } from '../../ui/thread-polling'
import { shownGroups } from '../../ui/threads-model'
import { mountProbe } from '../../ui/hooks/__tests__/mention-reader-fixture'
import type { SessionGithubApi } from '../session-github-api'
import {
  useSessionList,
  type SessionListControl,
  type SessionProjectsPort,
} from '../use-session-list'

const INSTALL_URL = 'https://github.com/apps/atlas/installations/new'

const ROW: StreamSessionRow = {
  sessionId: 'session-a',
  projectId: 'lotus',
  title: 'Agent SDK Updates',
  naming: false,
  mainThreadId: 'thread-1',
  createdAt: '2026-11-20T00:00:00.000Z',
  updatedAt: '2026-11-20T00:00:00.000Z',
  archivedAt: null,
  model: { ref: 'claude-sonnet-4-5', effort: 'high', fast: false },
  pullRequest: {
    repo: 'HannibalAI/lotus-maintainer',
    number: 63,
    url: 'https://github.com/HannibalAI/lotus-maintainer/pull/63',
    state: 'open',
    checks: { running: 0, passed: 1, failed: 0 },
    mergeable: true,
  },
}

const PROJECTS: SessionProjectsPort = {
  listProjects: async () => [
    {
      id: 'lotus',
      name: 'lotus-maintainer',
      repo: 'HannibalAI/lotus-maintainer',
      repos: ['HannibalAI/lotus-maintainer'],
      updatedAt: '2026-11-20T00:00:00.000Z',
    },
  ],
  moveProject: async () => [],
}

type TrackingStub = Pick<SessionGithubApi, 'repoTracking' | 'dismissAppInstallNotice'> & {
  asked: string[][]
  dismissed: string[]
  entries: readonly RepoTrackingWireEntry[]
}

const trackingStub = (): TrackingStub => {
  const stub: TrackingStub = {
    asked: [],
    dismissed: [],
    entries: [],
    repoTracking: async (repos) => {
      stub.asked.push([...repos])
      return stub.entries
    },
    dismissAppInstallNotice: async (repoFullName) => {
      stub.dismissed.push(repoFullName)
    },
  }
  stub.entries = [
    {
      repoFullName: 'hannibalai/lotus-maintainer',
      tracking: ERepoTracking.Polled,
      installUrl: INSTALL_URL,
    },
  ]
  return stub
}

const key = (name: string): KeyEvent =>
  new KeyEvent({
    name,
    ctrl: false,
    meta: false,
    shift: false,
    option: false,
    sequence: '',
    number: false,
    raw: '',
    eventType: 'press',
    source: 'raw',
  })

const feed = {
  getSnapshot: () => [ROW],
  subscribe: () => () => undefined,
  close: () => undefined,
}

const follow = () => feed

const probe: { list: SessionListControl | null; problems: string[]; opened: string[] } = {
  list: null,
  problems: [],
  opened: [],
}

const list = (): SessionListControl => {
  if (probe.list === null) throw new Error('the probe never mounted')
  return probe.list
}

const mounted = async (tracking: TrackingStub) => {
  probe.list = null
  probe.problems = []
  probe.opened = []

  function Harness(): React.ReactNode {
    probe.list = useSessionList({
      follow,
      onPick: () => undefined,
      now: () => Date.parse('2026-11-20T00:00:00.000Z'),
      projects: PROJECTS,
      trackingApi: tracking,
      openUrl: (url) => probe.opened.push(url),
      onProblem: (reason) => probe.problems.push(reason),
    })
    return <text>{probe.list.state.rows.length}</text>
  }

  const harness = await mountProbe({ render: () => <Harness />, props: {} })
  await harness.act(async () => {
    list().handleProjectsShown()
  })
  return harness
}

const settle = async (harness: { act: (run: () => Promise<void>) => Promise<void> }) => {
  await harness.act(async () => {
    await Promise.resolve()
  })
}

describe('a polled repository in the conversation list', () => {
  test('asks about the project repos and the repos its pull requests name', async () => {
    const tracking = trackingStub()
    const harness = await mounted(tracking)
    try {
      expect(tracking.asked).toHaveLength(1)
      expect(tracking.asked[0]).toEqual(['hannibalai/lotus-maintainer'])
    } finally {
      await harness.done()
    }
  })

  test('hangs the notice under the project and tags the pull request line', async () => {
    const tracking = trackingStub()
    const harness = await mounted(tracking)
    try {
      const [group] = shownGroups(list().state)

      expect(group?.notice).toEqual({
        repoFullName: 'hannibalai/lotus-maintainer',
        installUrl: INSTALL_URL,
      })
      expect(list().state.rows[0]?.chips?.map((chip) => chip.label)).toEqual(['#63  1✓', 'Polled'])
    } finally {
      await harness.done()
    }
  })

  test('runs the install action from the drawer keys', async () => {
    const tracking = trackingStub()
    const harness = await mounted(tracking)
    try {
      await harness.act(async () => {
        list().handleKey(key('tab'))
      })
      expect(list().state.focus).toBe(EThreadFocus.Notice)

      await harness.act(async () => {
        list().handleKey(key('return'))
      })
      expect(probe.opened).toEqual([INSTALL_URL])
    } finally {
      await harness.done()
    }
  })

  test('asks again when the drawer opens again', async () => {
    const tracking = trackingStub()
    const harness = await mounted(tracking)
    try {
      await harness.act(async () => {
        list().handleTrackingShown()
      })
      expect(tracking.asked).toHaveLength(2)
    } finally {
      await harness.done()
    }
  })

  test('asks again after the install action', async () => {
    const tracking = trackingStub()
    const harness = await mounted(tracking)
    try {
      await harness.act(async () => {
        list().handleKey(key('tab'))
      })
      await harness.act(async () => {
        list().handleKey(key('return'))
      })
      await settle(harness)
      expect(probe.opened).toEqual([INSTALL_URL])
      expect(tracking.asked).toHaveLength(2)
    } finally {
      await harness.done()
    }
  })

  test('dismisses the notice for the repo and drops it at once', async () => {
    const tracking = trackingStub()
    const harness = await mounted(tracking)
    try {
      await harness.act(async () => {
        list().handleKey(key('tab'))
      })
      await harness.act(async () => {
        list().handleKey(key('right'))
        list().handleKey(key('return'))
      })
      await settle(harness)

      expect(tracking.dismissed).toEqual(['hannibalai/lotus-maintainer'])
      expect(shownGroups(list().state)[0]?.notice).toBeUndefined()
      expect(list().state.focus).toBe(EThreadFocus.Rows)
    } finally {
      await harness.done()
    }
  })
})
