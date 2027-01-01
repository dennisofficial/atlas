import { EDataSource, EJobKind, EPublisher } from '@dltech/atlas-core'
import type { FactoryJob, FactoryView } from '@dltech/atlas-protocol'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act, createElement, type ReactNode } from 'react'

import {
  expoRouterMock,
  lucideNativeMock,
  reactNativeMock,
  uiNativeMock,
} from '../../thread/__tests__/react-native-mock'
import { EResourceState } from '../../settings/api-resource-state'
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
  missingSources: [],
}

const decisions = {
  client: null,
  items: null as readonly { routineId: string }[] | null,
  state: EResourceState.Loading,
  settled: 0,
  reload: mock(() => undefined),
}
const factoryReload = mock(() => undefined)
const historyReload = mock(() => undefined)
const backlogShows: boolean[] = []
const resumeLocks: boolean[] = []

const nothing = () => null

mock.module('react-native', reactNativeMock)
mock.module('lucide-react-native', lucideNativeMock)
mock.module('@dltech/atlas-ui-native', uiNativeMock)
mock.module('expo-router', expoRouterMock)
mock.module('../../backlog/decisions/use-decisions', () => ({ useDecisions: () => decisions }))
mock.module('../../backlog/routine-backlog', () => ({
  RoutineBacklog: ({ hidesDecisions = false }: { hidesDecisions?: boolean }) => {
    backlogShows.push(!hidesDecisions)
    return null
  },
}))
mock.module('../../layout/tab-scroll', () => ({
  TabScroll: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
}))
mock.module('../../layout/use-content-width', () => ({ useContentWidth: () => 390 }))
mock.module('../../navigation/header-options', () => ({ pushedHeaderOptionsOf: () => ({}) }))
mock.module('../../routines/routine-kpi-section', () => ({ RoutineKpiSection: nothing }))
mock.module('../../settings/settings-parts', () => ({
  ActionRow: nothing,
  NavRow: nothing,
  EActionTone: { Destructive: 'destructive' },
}))
mock.module('../factory-decisions', () => ({ FactoryDecisions: nothing }))
mock.module('../factory-shipped', () => ({ FactoryShipped: nothing }))
mock.module('../factory-status-card', () => ({ FactoryStatusCard: nothing }))
mock.module('../runs/factory-run-list', () => ({ FactoryRunList: nothing }))
mock.module('../runs/use-factory-runs', () => ({
  useFactoryRuns: () => ({ runs: [], failed: false, reload: historyReload }),
}))
mock.module('../use-factory-run-now', () => ({
  handleOpenFactorySession: nothing,
  useFactoryRunNow: () => ({ starting: false, runNow: nothing }),
}))
mock.module('../use-factory-view', () => ({
  useFactoryView: () => ({
    view,
    page: EFactoryPage.Ready,
    client: null,
    sessions: [],
    since: null,
    stale: false,
    refreshing: false,
    reload: factoryReload,
    handleRefresh: nothing,
  }),
}))
mock.module('../job/factory-job-actions', () => ({
  FactoryJobActions: ({ locked }: { locked: boolean }) => {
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
  return {
    retry: () => host.querySelector<HTMLButtonElement>(RETRY),
    unmount: async () => act(async () => root.unmount()),
  }
}

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})
afterAll(async () => {
  await GlobalRegistrator.unregister()
})
beforeEach(() => {
  decisions.reload.mockClear()
  factoryReload.mockClear()
  backlogShows.length = 0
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
  it('says the request failed and loads them again on a tap', async () => {
    decisions.items = null
    decisions.state = EResourceState.Failed
    const screen = await mounted()
    const retry = screen.retry()
    expect(retry).not.toBeNull()
    await act(async () => retry?.click())
    expect(decisions.reload).toHaveBeenCalledTimes(1)
    expect(factoryReload).toHaveBeenCalledTimes(1)
    await screen.unmount()
  })

  it('shows no failure once they are there', async () => {
    decisions.items = []
    decisions.state = EResourceState.Ready
    const screen = await mounted()
    expect(screen.retry()).toBeNull()
    await screen.unmount()
  })

  it('leaves them in the backlog of the job while the list above is missing', async () => {
    decisions.items = null
    decisions.state = EResourceState.Failed
    const missing = await mounted()
    expect(backlogShows.at(-1)).toBe(true)
    await missing.unmount()

    decisions.items = []
    decisions.state = EResourceState.Ready
    const there = await mounted()
    expect(backlogShows.at(-1)).toBe(false)
    await there.unmount()
  })
})
