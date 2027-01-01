import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import * as realNavigation from 'next/navigation'

import { EBacklogState, ESessionStatus } from '@dltech/atlas-core'
import type { FactoryJobRun, FactoryProjectSummary } from '@dltech/atlas-protocol'

import { factoryItemFixture, factoryShippedFixture, factoryViewFixture } from '../factory-fixtures'
import { mountFactory, serveFactory, unmountFactory } from './factory-dom'

mock.module('next/navigation', () => ({
  ...realNavigation,
  useRouter: () => ({ push: () => {}, replace: () => {} }),
  useParams: () => ({ projectId: 'harbor', routineId: 'rt-test-health' }),
}))

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  mock.module('next/navigation', () => realNavigation)
  await unregisterDom()
})

afterEach(unmountFactory)

const runOf = (state: ESessionStatus): FactoryJobRun => ({
  routineId: 'rt-dependencies',
  name: 'Dependencies',
  runId: 'run-1',
  at: '2027-01-01T08:00:00.000Z',
  outcome: 'started',
  reason: null,
  sessionId: 's-deps',
  state,
})

const summaryOf = (over: Partial<FactoryProjectSummary> = {}): FactoryProjectSummary => ({
  projectId: 'harbor',
  projectName: 'Harbor Hosting',
  factory: { enabled: true },
  shipped: 2,
  inReview: 0,
  decisions: 0,
  nextRunAt: '2027-01-02T07:00:00.000Z',
  failedJobs: [],
  lastRuns: [],
  ...over,
})

const asking = {
  ...factoryItemFixture({
    state: EBacklogState.NeedsDecision,
    decision: {
      question: 'Delete the old snapshots?',
      options: ['Delete', 'Keep'],
      recommended: 'Delete',
      why: 'Nothing reads them',
      askedAt: '2027-01-01T07:00:00.000Z',
      askedBy: 's-1',
      answer: null,
    },
  }),
  projectName: 'Harbor Hosting',
}

const sessionIn = (state: ESessionStatus) => () => ({
  sessions: [{ sessionId: 's-deps', title: 'Dependencies', status: { state } }],
})

const listOf =
  (over: { summary?: Partial<FactoryProjectSummary>; total?: number } = {}) =>
  () => ({
    projects: [summaryOf(over.summary)],
    decisions: over.total === undefined ? [] : [asking],
    decisionsTotal: over.total ?? 0,
  })

const mountOverview = async (): Promise<HTMLElement> => {
  const { FactoryOverviewRoute } = await import('../factory-overview-route')
  return mountFactory(<FactoryOverviewRoute />)
}

const mountSidebar = async (): Promise<HTMLElement> => {
  const { FactorySidebarList } = await import('../factory-sidebar-list')
  return mountFactory(<FactorySidebarList activeProjectId={null} />)
}

const mountProject = async (): Promise<HTMLElement> => {
  const { FactoryProjectRoute } = await import('../factory-project-route')
  return mountFactory(<FactoryProjectRoute />)
}

const mountJob = async (): Promise<HTMLElement> => {
  const { FactoryJobRoute } = await import('../factory-job-route')
  return mountFactory(<FactoryJobRoute />)
}

const rowIn = (host: HTMLElement): string =>
  host.querySelector('a[href="/factory/harbor"]')?.textContent ?? ''

describe('the project list, matched with live sessions', () => {
  const failingList = listOf({ summary: { lastRuns: [runOf(ESessionStatus.RunningTool)] } })

  it('names on the overview a run that failed after the list was read', async () => {
    serveFactory({ 'factory.list': failingList, 'sessions.list': sessionIn(ESessionStatus.Failed) })
    const host = await mountOverview()

    expect(rowIn(host)).toContain('Dependencies failed')
  })

  it('marks in the sidebar a run that failed after the list was read', async () => {
    serveFactory({ 'factory.list': failingList, 'sessions.list': sessionIn(ESessionStatus.Failed) })
    const host = await mountSidebar()

    expect(rowIn(host)).toContain('Failed')
  })

  it('drops the failure of a run that works again', async () => {
    const recovered = listOf({ summary: { lastRuns: [runOf(ESessionStatus.Failed)] } })
    serveFactory({
      'factory.list': recovered,
      'sessions.list': sessionIn(ESessionStatus.RunningTool),
    })
    const host = await mountOverview()

    expect(rowIn(host)).not.toContain('failed')
  })
})

describe('a list that is shorter than its total', () => {
  it('counts every waiting decision on the overview', async () => {
    serveFactory({ 'factory.list': listOf({ summary: { decisions: 60 }, total: 60 }) })
    const host = await mountOverview()

    expect(host.textContent).toContain('Waiting for you · 60')
    expect(host.textContent).toContain('Showing the oldest 1 of 60.')
  })

  it('counts every decision and shipped item of a project', async () => {
    serveFactory({
      'factory.list': listOf({ summary: { decisions: 5 }, total: 5 }),
      'factory.read': () => factoryViewFixture({ shippedTotal: 72 }),
    })
    const host = await mountProject()

    expect(host.textContent).toContain('5 decisions waiting')
    expect(host.textContent).toContain('Showing the oldest 1 of 5.')
    expect(host.textContent).toContain('These are the latest 1 of 72.')
  })

  it('does not call a job calm when older work of its project did not load', async () => {
    serveFactory({
      'factory.list': listOf({ summary: { decisions: 3 }, total: 3 }),
      'factory.read': () =>
        factoryViewFixture({
          shipped: [{ ...factoryShippedFixture, routineId: 'rt-dependencies' }],
          shippedTotal: 72,
        }),
      'routines.runs': () => ({ runs: [] }),
    })
    const host = await mountJob()

    expect(host.textContent).toContain('2 more decisions of this project are not loaded.')
    expect(host.textContent).toContain(
      'Only the latest 1 of the 72 shipped items of this project are loaded.',
    )
  })

  it('says nothing more when every item of the project loaded', async () => {
    serveFactory({
      'factory.list': listOf({ summary: { decisions: 1 }, total: 1 }),
      'factory.read': () => factoryViewFixture(),
    })
    const host = await mountProject()

    expect(host.textContent).toContain('1 decision waiting')
    expect(host.textContent).not.toContain('Showing the oldest')
    expect(host.textContent).not.toContain('These are the latest')
  })
})
