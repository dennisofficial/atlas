import { EBacklogState } from '@dltech/atlas-core'
import type { FactoryListOutput, FactoryView } from '@dltech/atlas-protocol'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, describe, expect, it, mock } from 'bun:test'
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

const shippedItem = itemOf({ number: 7, state: EBacklogState.Shipped, title: 'Cache in CI' })

const view: FactoryView = {
  projectId: 'p1',
  projectName: 'Harbor',
  factory: { enabled: true },
  repositories: [],
  openWorkLimit: 3,
  jobs: [],
  shipped: [shippedItem],
  shippedTotal: 1,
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

let shown = view
let viewStale = false
let answer: () => Promise<FactoryListOutput> = async () => listOf(0)
const client = { list: () => answer() }

const nothing = () => null

mock.module('react-native', reactNativeMock)
mock.module('lucide-react-native', lucideNativeMock)
mock.module('@dltech/atlas-ui-native', uiNativeMock)
mock.module('expo-router', expoRouterMock)
mock.module('../../backlog/use-backlog-client', () => ({ useBacklogClient: () => null }))
mock.module('../../settings/settings-provider', () => ({
  useSettings: () => ({ values: new Map() }),
}))
mock.module('../../settings/choice-row', () => ({ ChoiceRow: nothing }))
mock.module('../../settings/field-row', () => ({ FieldRow: nothing }))
const restoreSettingsParts = await mockSettingsParts({ ActionRow: nothing, NavRow: nothing })
mock.module('../setup/factory-custom-job', () => ({ FactoryCustomJob: nothing }))
mock.module('../setup/factory-job-schedule-rows', () => ({ JobScheduleRows: nothing }))
mock.module('../use-factory-client', () => ({ useFactoryClient: () => null }))
mock.module('../../layout/tab-scroll', () => ({
  TabScroll: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
}))
mock.module('../../layout/use-content-width', () => ({ useContentWidth: () => 390 }))
mock.module('../../navigation/header-options', () => ({ pushedHeaderOptionsOf: () => ({}) }))
const realJobsSection = { ...(await import('../factory-jobs-section')) }
const realStatusCard = { ...(await import('../../routine-parts/status-card')) }
mock.module('../factory-jobs-section', () => ({ FactoryJobsSection: nothing }))
mock.module('../../routine-parts/status-card', () => ({
  StatusCard: ({ status }: { status: { title: string } }) =>
    createElement('span', null, status.title),
}))
mock.module('../project/factory-backlog', () => ({ FactoryBacklog: nothing }))
mock.module('../project/factory-header-actions', () => ({ FactoryHeaderActions: nothing }))
const realRunNow = { ...(await import('../use-factory-run-now')) }
mock.module('../use-factory-run-now', () => ({
  useFactoryRunNow: () => ({ starting: false, runNow: nothing }),
}))
mock.module('../use-factory-view', () => ({
  useFactoryView: () => ({
    view: shown,
    page: EFactoryPage.Ready,
    client,
    sessions: [],
    since: null,
    stale: viewStale,
    refreshing: false,
    reload: nothing,
    handleRefresh: nothing,
  }),
}))

const { FactoryProjectScreen } = await import('../project/factory-project-screen')

const CALM = 'Nothing needs your attention'

const textShown = async () => {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  const root = createRoot(host)
  await act(async () => root.render(<FactoryProjectScreen projectId="p1" />))
  await act(async () => {})
  const text = host.textContent ?? ''
  await act(async () => root.unmount())
  return text
}

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})
afterAll(async () => {
  mock.module('../factory-jobs-section', () => realJobsSection)
  mock.module('../use-factory-run-now', () => realRunNow)
  mock.module('../../routine-parts/status-card', () => realStatusCard)
  restoreSettingsParts()
  await GlobalRegistrator.unregister()
})

describe('what a factory project counts', () => {
  it('counts the decisions that wait, not the ones that loaded', async () => {
    shown = view
    answer = async () => listOf(4)
    const text = await textShown()
    expect(text).toContain('4 decisions waiting')
    expect(text).toContain('Older decisions of other projects load first.')
  })

  it('says how much of the shipped work it shows', async () => {
    shown = { ...view, shippedTotal: 12 }
    answer = async () => listOf(0)
    expect(await textShown()).toContain('These are the latest 1 of 12.')
    shown = view
    expect(await textShown()).not.toContain('These are the latest')
  })

  it('counts shipped work it did not load before it calls the factory quiet', async () => {
    shown = { ...view, shipped: [], shippedTotal: 3 }
    answer = async () => listOf(0)
    expect(await textShown()).not.toContain(CALM)
    shown = { ...view, shipped: [], shippedTotal: 0 }
    expect(await textShown()).toContain(CALM)
  })

  it('stays silent about being quiet while the decisions did not load', async () => {
    shown = { ...view, shipped: [], shippedTotal: 0 }
    answer = async () => {
      throw new Error('offline')
    }
    const text = await textShown()
    expect(text).not.toContain(CALM)
    expect(text).toContain('could not be refreshed')
  })

  it('stays silent about being quiet while the project did not refresh', async () => {
    shown = { ...view, shipped: [], shippedTotal: 0 }
    answer = async () => listOf(0)
    viewStale = true
    const text = await textShown()
    viewStale = false
    expect(text).not.toContain(CALM)
    expect(text).toContain('could not be refreshed')
  })
})
