import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import * as realNavigation from 'next/navigation'

import { EBacklogState } from '@dltech/atlas-core'
import type { FactoryProjectSummary } from '@dltech/atlas-protocol'

import { trpcFailure } from '@/features/threads/data/__tests__/trpc-fake'

import { factoryItemFixture } from '../factory-fixtures'
import { buttonIn, callsTo, mountFactory, press, serveFactory, unmountFactory } from './factory-dom'

mock.module('next/navigation', () => ({
  ...realNavigation,
  useRouter: () => ({ push: () => {}, replace: () => {} }),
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

const summaryOf = (over: Partial<FactoryProjectSummary>): FactoryProjectSummary => ({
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

const mountRoute = async (): Promise<HTMLElement> => {
  const { FactoryOverviewRoute } = await import('../factory-overview-route')
  return mountFactory(<FactoryOverviewRoute />)
}

describe('FactoryOverviewRoute', () => {
  it('answers a decision without opening its project', async () => {
    const calls = serveFactory({
      'factory.list': () => ({
        projects: [summaryOf({ decisions: 1 })],
        decisions: [asking],
        decisionsTotal: 1,
      }),
      'routines.list': () => ({ routines: [] }),
      'backlog.answer': () => ({ ok: true, item: asking, sessionId: 's-1' }),
    })
    const host = await mountRoute()
    expect(host.textContent).toContain('Waiting for you · 1')

    const collapsed = [...host.querySelectorAll('button')].find((button) =>
      (button.textContent ?? '').includes('Delete the old snapshots?'),
    )
    if (collapsed === undefined) throw new Error('no decision row')
    await press(collapsed)
    await press(buttonIn(host, 'Delete (recommended)'))

    expect(callsTo({ calls, procedure: 'backlog.answer' })[0]?.body).toMatchObject({
      projectId: 'harbor',
      number: 12,
      option: 'Delete',
    })
  })

  it('links each project, and says which to set up and which is off', async () => {
    serveFactory({
      'factory.list': () => ({
        projects: [
          summaryOf({}),
          summaryOf({
            projectId: 'meridian',
            projectName: 'Meridian Labs',
            factory: null,
            nextRunAt: null,
          }),
          summaryOf({
            projectId: 'northwind',
            projectName: 'Northwind',
            factory: { enabled: false },
            nextRunAt: null,
          }),
        ],
        decisions: [],
        decisionsTotal: 0,
      }),
      'routines.list': () => ({ routines: [] }),
    })
    const host = await mountRoute()

    expect(host.textContent).toContain('No decisions waiting')
    expect(host.querySelector('a[href="/factory/harbor"]')?.textContent).toContain('Next run')
    expect(host.querySelector('a[href="/factory/meridian"]')?.textContent).toContain('Set up')
    expect(host.querySelector('a[href="/factory/northwind"]')?.textContent).toContain('Off')
  })

  it('sends an operator with no project to add one', async () => {
    serveFactory({ 'routines.list': () => ({ routines: [] }) })
    const host = await mountRoute()

    expect(host.querySelector('a[href="/projects"]')?.textContent).toBe('Add a project')
  })

  it('says the factory is not available when the API is older than the page', async () => {
    serveFactory({
      'factory.list': () =>
        trpcFailure({ status: 404, message: 'No procedure found on path "factory.list"' }),
    })
    const host = await mountRoute()

    expect(host.textContent).toContain('Factory isn’t available yet')
  })

  it('does not tell the sidebar of an older API that projects failed to load', async () => {
    serveFactory({
      'factory.list': () =>
        trpcFailure({ status: 404, message: 'No procedure found on path "factory.list"' }),
    })
    const { FactorySidebarList } = await import('../factory-sidebar-list')
    const host = await mountFactory(<FactorySidebarList activeProjectId={null} />)

    expect(host.textContent).toContain('Factory isn’t available yet.')
    expect(host.textContent).not.toContain('Projects did not load')
  })
})
