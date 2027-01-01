import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import * as realNavigation from 'next/navigation'

import { ESessionStatus } from '@dltech/atlas-core'
import type { FactoryProjectSummary } from '@dltech/atlas-protocol'

import { factoryJobFixture, factoryRunFixture, factoryViewFixture } from '../factory-fixtures'
import { buttonIn, mountFactory, press, serveFactory, unmountFactory } from './factory-dom'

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

const waitingRun = factoryRunFixture({ state: ESessionStatus.WaitingForOperator })

const summary: FactoryProjectSummary = {
  projectId: 'harbor',
  projectName: 'Harbor Hosting',
  factory: { enabled: true },
  shipped: 2,
  inReview: 0,
  decisions: 0,
  nextRunAt: '2027-01-02T07:00:00.000Z',
  failedJobs: [],
  lastRuns: [{ ...waitingRun, routineId: 'rt-test-health', name: 'Test health' }],
}

const serve = () =>
  serveFactory({
    'factory.list': () => ({ projects: [summary], decisions: [], decisionsTotal: 0 }),
    'factory.read': () =>
      factoryViewFixture({ jobs: [factoryJobFixture({ lastRun: waitingRun })] }),
    'routines.list': () => ({ routines: [] }),
    'routines.runs': () => ({
      runs: [
        {
          runId: waitingRun.runId,
          scheduledFor: waitingRun.at,
          at: waitingRun.at,
          outcome: 'started',
          reason: null,
          sessionId: waitingRun.sessionId,
          state: waitingRun.state,
        },
      ],
    }),
  })

const mountProject = async (): Promise<HTMLElement> => {
  const { FactoryProjectRoute } = await import('../factory-project-route')
  return mountFactory(<FactoryProjectRoute />)
}

const mountJob = async (): Promise<HTMLElement> => {
  const { FactoryJobRoute } = await import('../factory-job-route')
  return mountFactory(<FactoryJobRoute />)
}

const amberTextIn = (host: HTMLElement, words: string): Element[] =>
  [...host.querySelectorAll('.text-warning')].filter((node) => node.textContent === words)

const sessionLinkIn = (host: HTMLElement, words: string): Element | undefined =>
  [...host.querySelectorAll('a[href="/sessions/s-run"]')].find((link) => link.textContent === words)

describe('a factory run that waits for the operator', () => {
  it('heads the project page, with its session', async () => {
    serve()
    const host = await mountProject()

    expect(host.textContent).toContain('Test health is waiting for you')
    expect(sessionLinkIn(host, 'Open session')).toBeDefined()
    expect(host.textContent).not.toContain('is running')
  })

  it('is marked on the job row, where it can be seen', async () => {
    serve()
    const host = await mountProject()

    expect(amberTextIn(host, 'Waiting for you')).toHaveLength(1)
  })

  it('names itself on the line of the project in the overview', async () => {
    serve()
    const { FactoryOverviewRoute } = await import('../factory-overview-route')
    const host = await mountFactory(<FactoryOverviewRoute />)
    const line = [...host.querySelectorAll('a[href="/factory/harbor"] .text-warning')]

    expect(line.map((node) => node.textContent)).toEqual(['Test health is waiting for you'])
  })

  it('marks the project in the sidebar', async () => {
    serve()
    const { FactorySidebarList } = await import('../factory-sidebar-list')
    const host = await mountFactory(<FactorySidebarList activeProjectId={null} />)

    expect(amberTextIn(host, 'Waiting for you')).toHaveLength(1)
  })

  it('heads the job page, and is not called running in its history', async () => {
    serve()
    const host = await mountJob()

    expect(host.textContent).toContain('Test health is waiting for you')
    expect(amberTextIn(host, 'Waiting for you')).toHaveLength(1)
    expect(host.textContent).not.toContain('Running')
    expect(buttonIn(host, 'Run now').disabled).toBe(true)

    const row = [...host.querySelectorAll('button')].find((button) =>
      (button.textContent ?? '').includes('Waiting for you'),
    )
    if (row === undefined) throw new Error('no run row')
    await press(row)

    expect(host.textContent).toContain('The session stopped until you answer.')
  })
})
