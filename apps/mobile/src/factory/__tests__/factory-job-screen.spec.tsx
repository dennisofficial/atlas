import {
  EBacklogState,
  EDataSource,
  EJobKind,
  EPublisher,
  ESessionStatus,
} from '@dltech/atlas-core'
import type {
  FactoryJob,
  FactoryListOutput,
  FactoryView,
  RoutineRunRow,
} from '@dltech/atlas-protocol'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act, createElement, type ReactNode } from 'react'

import { itemOf } from '../../backlog/__tests__/backlog-fixtures'
import { mockSettingsParts } from '../../settings/__tests__/settings-parts-mock'
import {
  expoRouterMock,
  lucideNativeMock,
  reactNativeMock,
  uiNativeMock,
} from '../../thread/__tests__/react-native-mock'
import { EFactoryPage } from '../factory-page-state'

const AT = '2027-01-01T08:00:00.000Z'

const job: FactoryJob = {
  routine: {
    routineId: 'rt-deps',
    projectId: 'p1',
    name: 'Dependencies',
    prompt: 'Do the job.',
    cron: '0 7 * * *',
    timezone: 'UTC',
    once: false,
    publisher: EPublisher.AtlasBot,
    enabled: true,
    model: null,
    effort: null,
    fast: null,
    nextRunAt: '2027-01-02T07:00:00.000Z',
    lastRunAt: null,
    lastSessionId: null,
    createdAt: AT,
    updatedAt: AT,
    kpis: [],
    jobKind: EJobKind.Dependencies,
  },
  instructions: '',
  nextRunAt: '2027-01-02T07:00:00.000Z',
  lastRun: null,
}

const view: FactoryView = {
  projectId: 'p1',
  projectName: 'Harbor',
  factory: { enabled: true },
  repositories: [],
  openWorkLimit: 3,
  jobs: [job],
  shipped: [],
  shippedTotal: 0,
  missingSources: [],
}

const listOf = (waiting: number): FactoryListOutput => ({
  projects: [
    {
      projectId: 'p1',
      projectName: 'Harbor',
      factory: { enabled: true },
      shipped: 0,
      inReview: 0,
      decisions: waiting,
      nextRunAt: null,
      failedJobs: [],
      lastRuns: [],
    },
  ],
  decisions: [],
  decisionsTotal: waiting,
})

let answer: () => Promise<FactoryListOutput> = async () => listOf(0)
let history: readonly RoutineRunRow[] = []
const list = mock(() => answer())
const client = { list, routines: { runs: async () => [...history] } }
const factoryReload = mock(() => undefined)
const backlogHides: (readonly number[])[] = []
const resumeLocks: boolean[] = []

const nothing = () => null

mock.module('react-native', reactNativeMock)
mock.module('lucide-react-native', lucideNativeMock)
const Children = ({ children }: { children?: ReactNode }) => createElement('div', null, children)
mock.module('@dltech/atlas-ui-native', () => ({
  ...uiNativeMock(),
  CardList: Children,
  CardRow: Children,
}))
mock.module('expo-router', expoRouterMock)
mock.module('../../backlog/use-backlog-client', () => ({ useBacklogClient: () => null }))
mock.module('../../backlog/routine-backlog', () => ({
  RoutineBacklogView: nothing,
  RoutineBacklog: ({ listedAbove = [] }: { listedAbove?: readonly number[] }) => {
    backlogHides.push(listedAbove)
    return null
  },
}))
mock.module('../../layout/tab-scroll', () => ({
  TabScroll: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
}))
mock.module('../../layout/use-content-width', () => ({ useContentWidth: () => 390 }))
mock.module('../../navigation/header-options', () => ({ pushedHeaderOptionsOf: () => ({}) }))
mock.module('../../routines/routine-kpi-section', () => ({ RoutineKpiSection: nothing }))
const restoreSettingsParts = await mockSettingsParts({ ActionRow: nothing, NavRow: nothing })
const realStatusCard = { ...(await import('../../routine-parts/status-card')) }
mock.module('../../routine-parts/status-card', () => ({ StatusCard: nothing }))
const realRunNow = { ...(await import('../use-factory-run-now')) }
mock.module('../use-factory-run-now', () => ({
  useFactoryRunNow: () => ({ starting: false, runNow: nothing }),
}))
mock.module('../use-factory-view', () => ({
  useFactoryView: () => ({
    view,
    page: EFactoryPage.Ready,
    client,
    sessions: [],
    since: null,
    stale: false,
    refreshing: false,
    reload: factoryReload,
    handleRefresh: nothing,
  }),
}))
const realPageActions = { ...(await import('../../routine-parts/page-actions')) }
mock.module('../../routine-parts/page-actions', () => ({
  PageActions: ({ locked }: { locked: boolean }) => {
    resumeLocks.push(locked)
    return null
  },
}))
mock.module('../job/use-factory-job-changes', () => ({
  useFactoryJobChanges: () => ({ switching: false, removing: false }),
}))

const { FactoryJobScreen } = await import('../job/factory-job-screen')

const RETRY = 'button[aria-label="Could not refresh. Try again"]'

const mounted = async () => {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  const root = createRoot(host)
  await act(async () => root.render(<FactoryJobScreen projectId="p1" routineId="rt-deps" />))
  await act(async () => {})
  return {
    text: () => host.textContent ?? '',
    retry: () => host.querySelector<HTMLButtonElement>(RETRY),
    unmount: async () => act(async () => root.unmount()),
  }
}

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})
afterAll(async () => {
  mock.module('../../routine-parts/status-card', () => realStatusCard)
  mock.module('../../routine-parts/page-actions', () => realPageActions)
  mock.module('../use-factory-run-now', () => realRunNow)
  restoreSettingsParts()
  await GlobalRegistrator.unregister()
})
beforeEach(() => {
  answer = async () => listOf(0)
  history = []
  view.shipped = []
  view.shippedTotal = 0
  list.mockClear()
  factoryReload.mockClear()
  backlogHides.length = 0
})

describe('what a factory job counts', () => {
  it('says older shipped work of the project did not load', async () => {
    view.shipped = [itemOf({ state: EBacklogState.Shipped, routineId: 'rt-deps' })]
    view.shippedTotal = 9
    const screen = await mounted()
    expect(screen.text()).toContain(
      'Only the latest 1 of the 9 shipped items of this project are loaded.',
    )
    await screen.unmount()
  })

  it('says some decisions of the project did not load', async () => {
    answer = async () => listOf(2)
    const screen = await mounted()
    expect(screen.text()).toContain('2 more decisions of this project are not loaded.')
    await screen.unmount()
  })

  it('keeps the decisions it lists out of the backlog of the job, and only those', async () => {
    const waiting = itemOf({ number: 4, projectId: 'p1', routineId: 'rt-deps' })
    answer = async () => {
      const list = listOf(2)
      return { ...list, decisions: [{ ...waiting, projectName: 'Harbor' }] }
    }
    const screen = await mounted()
    expect(backlogHides.at(-1)).toEqual([4])
    await screen.unmount()
  })
})

describe('the run history of a factory job', () => {
  const runOf = (runId: string, at: string): RoutineRunRow => ({
    runId,
    scheduledFor: at,
    outcome: 'started',
    reason: null,
    sessionId: `s-${runId}`,
    at,
    state: ESessionStatus.Idle,
  })

  it('says why an older run failed', async () => {
    history = [
      runOf('new', '2027-01-01T08:00:00.000Z'),
      {
        ...runOf('old', '2026-12-31T08:00:00.000Z'),
        state: ESessionStatus.Failed,
        reason: 'The tests did not start.',
      },
    ]
    const screen = await mounted()
    expect(screen.text()).toContain('The tests did not start.')
    await screen.unmount()
  })
})

describe('a factory job without its data source', () => {
  const lockedWhen = async (enabled: boolean) => {
    view.missingSources = [EDataSource.Posthog]
    view.jobs = [
      { ...job, routine: { ...job.routine, jobKind: EJobKind.ProductionErrors, enabled } },
    ]
    resumeLocks.length = 0
    const screen = await mounted()
    await screen.unmount()
    view.missingSources = []
    view.jobs = [job]
    return resumeLocks.at(-1)
  }

  it('can be paused but not resumed', async () => {
    expect(await lockedWhen(true)).toBe(false)
    expect(await lockedWhen(false)).toBe(true)
  })
})

describe('the decisions of a factory job', () => {
  const offline = async (): Promise<FactoryListOutput> => {
    throw new Error('offline')
  }

  it('says the request failed and loads them again on a tap', async () => {
    answer = offline
    const screen = await mounted()
    const retry = screen.retry()
    expect(retry).not.toBeNull()
    list.mockClear()
    await act(async () => retry?.click())
    expect(list).toHaveBeenCalledTimes(1)
    expect(factoryReload).toHaveBeenCalledTimes(1)
    await screen.unmount()
  })

  it('shows no failure once they are there', async () => {
    const screen = await mounted()
    expect(screen.retry()).toBeNull()
    await screen.unmount()
  })

  it('leaves them in the backlog of the job while the list above is missing', async () => {
    answer = offline
    const screen = await mounted()
    expect(backlogHides.at(-1)).toEqual([])
    await screen.unmount()
  })
})
