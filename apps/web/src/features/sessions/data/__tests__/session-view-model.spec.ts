import { describe, expect, it } from 'bun:test'

import { EServiceStatus, ESessionStatus } from '@dltech/atlas-core'
import type { ServiceRow } from '@dltech/atlas-plugin-services/core'
import type { SessionViewOutput } from '@dltech/atlas-protocol'

import { checksTallyOf } from '@/features/threads/data/header-model'

import {
  contextOfView,
  groupedServiceRows,
  pullRequestEntryOf,
  rowPullRequestEntryOf,
  sessionViewModelOf,
} from '../session-view-model'

const sessionViewFixture = {
  at: 413,
  status: { state: ESessionStatus.Thinking, lease: { epoch: 1, holderHostId: 7, live: true } },
  context: null,
  spend: {
    rows: [],
    tally: {
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      uncachedInputTokens: 0,
      costUsd: null,
    },
  },
  checkouts: { repos: [], primary: null },
  pullRequests: [],
  subscriptions: [],
  pluginViews: {},
} satisfies SessionViewOutput

const linked = {
  repo: 'owner/atlas',
  number: 7,
  url: 'https://github.com/owner/atlas/pull/7',
  branch: 'topic',
  state: {
    title: 'Fix it',
    state: 'open',
    headSha: 'abc',
    checks: { running: 2, passed: 3, failed: 0, expected: 1 },
    mergeable: false,
    mergeQueued: true,
    autoMerge: false,
    updatedAt: '2026-11-06T10:00:00.000Z',
  },
}

const viewOf = (overrides: Partial<SessionViewOutput>): SessionViewOutput => ({
  ...sessionViewFixture,
  ...overrides,
})

describe('pullRequestEntryOf', () => {
  it('carries state, checks and mergeability from the server state', () => {
    const entry = pullRequestEntryOf({
      pullRequest: linked,
      primaryBranch: 'topic',
    })
    expect(entry).toMatchObject({
      repo: 'owner/atlas',
      number: 7,
      url: linked.url,
      branch: 'topic',
      state: 'open',
      title: 'Fix it',
      checksRunning: 2,
      checksPassed: 3,
      checksFailed: 0,
      checksExpected: 1,
      mergeable: false,
      mergeQueued: true,
      autoMerge: false,
      current: true,
    })
    expect(checksTallyOf(entry)).toEqual({ running: 2, passed: 3, failed: 0, expected: 1 })
  })

  it('leaves everything unknown when the server has no state for the pull request', () => {
    const entry = pullRequestEntryOf({
      pullRequest: { ...linked, state: null },
      primaryBranch: undefined,
    })
    expect(entry.state).toBeUndefined()
    expect(entry.checksRunning).toBeUndefined()
    expect(entry.checksPassed).toBeUndefined()
    expect(entry.checksFailed).toBeUndefined()
    expect(entry.mergeable).toBeUndefined()
    expect(entry.current).toBe(false)
  })

  it('marks a pull request on another branch as not current', () => {
    expect(pullRequestEntryOf({ pullRequest: linked, primaryBranch: 'main' }).current).toBe(false)
  })
})

describe('rowPullRequestEntryOf', () => {
  it('maps the row pull request and leaves absent state and checks unknown', () => {
    const entry = rowPullRequestEntryOf({
      repo: 'owner/atlas',
      number: 7,
      url: linked.url,
      state: null,
      checks: null,
      mergeable: null,
    })
    expect(entry.state).toBeUndefined()
    expect(entry.checksRunning).toBeUndefined()
    expect(entry.number).toBe(7)
  })

  it('carries row state and checks', () => {
    const entry = rowPullRequestEntryOf({
      repo: 'owner/atlas',
      number: 7,
      url: linked.url,
      state: 'merged',
      checks: { running: 0, passed: 4, failed: 1, expected: 0 },
    })
    expect(entry).toMatchObject({
      state: 'merged',
      checksPassed: 4,
      checksFailed: 1,
    })
  })
})

describe('contextOfView', () => {
  const meter = {
    used: 1200,
    window: 200000,
    measuredThroughSeq: 4,
  }

  it('is null without a context meter', () => {
    expect(contextOfView(viewOf({ context: null }))).toBeNull()
  })

  it('is null when the model window is unknown', () => {
    expect(contextOfView(viewOf({ context: { ...meter, window: null } }))).toBeNull()
  })

  it('reports used and limit, leaving an unmeasured reading null', () => {
    expect(contextOfView(viewOf({ context: meter }))).toEqual({
      used: 1200,
      limit: 200000,
      breakdown: [],
    })
    expect(contextOfView(viewOf({ context: { ...meter, used: null } }))).toEqual({
      used: null,
      limit: 200000,
      breakdown: [],
    })
  })

  it('carries the estimated breakdown, empty when the producer had none', () => {
    const breakdown = [{ label: 'Tools', tokens: 400 }]

    expect(contextOfView(viewOf({ context: { ...meter, breakdown } }))?.breakdown).toEqual(
      breakdown,
    )
    expect(contextOfView(viewOf({ context: { ...meter, breakdown: null } }))?.breakdown).toEqual([])
  })
})

describe('sessionViewModelOf', () => {
  it('is empty without a view', () => {
    expect(sessionViewModelOf(undefined)).toEqual({
      branch: undefined,
      entries: [],
      subscriptionRows: [],
      shells: { running: 0, awaitingInput: false, labels: [], rows: [] },
      shellRows: [],
      serviceRows: [],
      crew: { running: 0, total: 0 },
      crewRows: [],
      agentRows: [],
      previews: [],
      mcpIcons: new Map(),
      plan: [],
      context: null,
      spend: null,
      compute: { costUsd: null, running: false, tick: null },
    })
  })

  it('takes the branch from the primary checkout and the spend tally as served', () => {
    const tally = {
      ...sessionViewFixture.spend.tally,
      inputTokens: 10,
      costUsd: 0.5,
    }
    const model = sessionViewModelOf(
      viewOf({
        checkouts: {
          repos: [],
          primary: { repo: 'owner/atlas', branch: 'topic' },
        },
        pullRequests: [linked],
        spend: { rows: [], tally },
      }),
    )
    expect(model.branch).toBe('topic')
    expect(model.entries.map((entry) => entry.number)).toEqual([7])
    expect(model.spend).toEqual(tally)
  })

  it('has no branch when there is no primary checkout', () => {
    expect(sessionViewModelOf(viewOf({})).branch).toBeUndefined()
  })

  it('builds the subscription rows from the served subscriptions', () => {
    const subscription = {
      id: 's1',
      threadId: 't1',
      provider: 'github.pull-request',
      target: { repo: 'github.com/owner/atlas', number: 7 },
      label: 'owner/atlas#7',
      events: [],
      createdBy: 'agent',
      createdAt: '2026-11-08T10:00:00.000Z',
    }
    const model = sessionViewModelOf(
      viewOf({ pullRequests: [linked], subscriptions: [subscription] }),
    )
    expect(model.subscriptionRows.map((row) => row.presentation.title)).toEqual(['#7 Fix it'])
    expect(model.subscriptionRows.map((row) => row.id)).toEqual(['s1'])
  })

  it('rosters the running shells from the plugin view', () => {
    const shell = {
      shellId: 'sh1',
      name: 'dev server',
      command: 'bun run dev',
      status: 'running',
      characters: 0,
      awaitingInput: true,
      changedAt: '2026-11-08T10:00:00.000Z',
    }
    const ended = { ...shell, shellId: 'sh2', name: 'build', status: 'exited' }
    const model = sessionViewModelOf(viewOf({ pluginViews: { shells: [shell, ended] } }))
    expect(model.shells).toEqual({
      running: 1,
      awaitingInput: true,
      labels: ['dev server'],
      rows: [{ shellId: 'sh1', name: 'dev server' }],
    })
  })

  it('lists the published services from the plugin view as previews', () => {
    const live = {
      serviceId: 'svc1',
      name: 'web',
      command: 'bun run dev',
      port: 4321,
      url: 'https://4321-abc.byatlas.dev',
      status: 'running',
      ready: true,
      changedAt: '2026-11-09T10:00:00.000Z',
    }
    const stopped = { ...live, serviceId: 'svc2', port: 4322, status: 'killed' }
    const model = sessionViewModelOf(viewOf({ pluginViews: { services: [live, stopped] } }))
    expect(model.previews).toEqual([
      { serviceId: 'svc1', label: 'web', port: 4321, url: 'https://4321-abc.byatlas.dev' },
    ])
  })
})

describe('groupedServiceRows', () => {
  const serviceRow = (overrides: Partial<ServiceRow> = {}): ServiceRow => ({
    serviceId: 'svc1',
    name: 'web',
    command: 'bun run dev',
    root: '/work/atlas',
    branch: 'main',
    declarationHash: 'hash-a',
    status: EServiceStatus.Running,
    ready: true,
    changedAt: '2026-11-27T16:00:00.000Z',
    ...overrides,
  })

  it('keeps one row per declared service, the newest of its launches', () => {
    const rows = groupedServiceRows([
      serviceRow({
        serviceId: 'svc1',
        status: EServiceStatus.Exited,
        changedAt: '2026-11-27T16:43:00.000Z',
      }),
      serviceRow({ serviceId: 'svc2', changedAt: '2026-11-27T16:54:00.000Z' }),
    ])
    expect(rows.map((row) => row.serviceId)).toEqual(['svc2'])
  })

  it('keeps a running launch over a newer ended one', () => {
    const rows = groupedServiceRows([
      serviceRow({
        serviceId: 'svc2',
        status: EServiceStatus.Killed,
        changedAt: '2026-11-27T16:54:00.000Z',
      }),
      serviceRow({ serviceId: 'svc1', changedAt: '2026-11-27T16:00:00.000Z' }),
    ])
    expect(rows.map((row) => row.serviceId)).toEqual(['svc1'])
  })

  it('keeps services of another root or branch apart', () => {
    const rows = groupedServiceRows([
      serviceRow(),
      serviceRow({ serviceId: 'svc2', branch: 'dennis/other' }),
      serviceRow({ serviceId: 'svc3', root: '/work/other' }),
    ])
    expect(rows.map((row) => row.serviceId)).toEqual(['svc1', 'svc2', 'svc3'])
  })

  it('keeps every undeclared service as its own row', () => {
    const rows = groupedServiceRows([
      serviceRow({ serviceId: 'svc1', name: undefined, declarationHash: undefined }),
      serviceRow({ serviceId: 'svc2', name: undefined, declarationHash: undefined }),
    ])
    expect(rows.map((row) => row.serviceId)).toEqual(['svc1', 'svc2'])
  })

  it('puts running services before ended ones', () => {
    const rows = groupedServiceRows([
      serviceRow({
        serviceId: 'svc1',
        name: 'web',
        status: EServiceStatus.Killed,
        changedAt: '2026-11-27T16:54:00.000Z',
      }),
      serviceRow({ serviceId: 'svc2', name: 'build', changedAt: '2026-11-27T16:00:00.000Z' }),
    ])
    expect(rows.map((row) => row.name)).toEqual(['build', 'web'])
  })

  it('gives the session view one row per declared service', () => {
    const first = {
      serviceId: 'svc1',
      name: 'web',
      command: 'bun run dev',
      root: '/work/atlas',
      branch: 'main',
      declarationHash: 'hash-a',
      status: 'killed',
      ready: true,
      changedAt: '2026-11-27T16:43:00.000Z',
    }
    const second = {
      ...first,
      serviceId: 'svc2',
      status: 'running',
      changedAt: '2026-11-27T16:54:00.000Z',
    }
    const model = sessionViewModelOf(viewOf({ pluginViews: { services: [first, second] } }))
    expect(model.serviceRows.map((row) => row.serviceId)).toEqual(['svc2'])
  })
})

describe('the plan on the session view model', () => {
  const planState = {
    tasks: [
      { ordinal: 1, text: 'Read the v2 pane brief', status: 'completed' },
      { ordinal: 2, text: 'Building the details variants', status: 'in_progress' },
    ],
    pending: {},
  }

  it('is empty without a plan view', () => {
    expect(sessionViewModelOf(undefined).plan).toEqual([])
    expect(sessionViewModelOf(viewOf({})).plan).toEqual([])
  })

  it('reads the tasks of the plan view', () => {
    const model = sessionViewModelOf(viewOf({ pluginViews: { plan: planState } }))
    expect(model.plan.map((task) => task.text)).toEqual([
      'Read the v2 pane brief',
      'Building the details variants',
    ])
  })
})
