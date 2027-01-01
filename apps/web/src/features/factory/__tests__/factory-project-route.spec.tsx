import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import * as realNavigation from 'next/navigation'

import { ESessionStatus } from '@dltech/atlas-core'

import { trpcFailure } from '@/features/threads/data/__tests__/trpc-fake'

import {
  factoryItemFixture,
  factoryJobFixture,
  factoryNewViewFixture,
  factoryRunFixture,
  factoryViewFixture,
} from '../factory-fixtures'
import {
  buttonIn,
  callsTo,
  mountFactory,
  pressBeforeRendering,
  serveFactory,
  unmountFactory,
} from './factory-dom'

mock.module('next/navigation', () => ({
  ...realNavigation,
  useRouter: () => ({ push: () => {}, replace: () => {} }),
  useParams: () => ({ projectId: 'harbor' }),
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

const mountRoute = async (): Promise<HTMLElement> => {
  const { FactoryProjectRoute } = await import('../factory-project-route')
  return mountFactory(<FactoryProjectRoute />)
}

describe('FactoryProjectRoute', () => {
  it('shows the project of an enabled factory under its breadcrumb', async () => {
    serveFactory({ 'factory.read': () => factoryViewFixture() })
    const host = await mountRoute()

    expect(host.querySelector('h1')?.textContent).toBe('Harbor Hosting')
    expect(host.querySelector('a[href="/factory"]')?.textContent).toBe('Factory')
    expect(host.querySelector('a[href="/factory/harbor/settings"]')).not.toBeNull()
    expect(host.textContent).toContain('Cache the install step')
    expect(host.querySelector('a[href="/factory/harbor/jobs/rt-test-health"]')).not.toBeNull()
  })

  it('starts one run for two quick presses of Retry job', async () => {
    const failed = factoryJobFixture({
      lastRun: factoryRunFixture({ state: ESessionStatus.Failed, reason: 'The sandbox stopped.' }),
    })
    const calls = serveFactory({
      'factory.read': () => factoryViewFixture({ jobs: [failed] }),
      'routines.runNow': () => ({ sessionId: 's-new' }),
    })
    const host = await mountRoute()
    const retry = buttonIn(host, 'Retry job')

    await pressBeforeRendering(retry, retry)

    expect(callsTo({ calls, procedure: 'routines.runNow' })).toHaveLength(1)
  })

  it('gives the backlog controls a 44px touch target on a phone', async () => {
    serveFactory({
      'factory.read': () => factoryViewFixture(),
      'backlog.list': () => ({ items: [factoryItemFixture()], total: 1 }),
    })
    const host = await mountRoute()

    const filter = host.querySelector('[aria-label="Filter backlog by job"]')?.parentElement
    expect(filter?.classList.contains('max-md:[&>select]:min-h-11')).toBe(true)
    expect(buttonIn(host, 'Add item').classList.contains('max-md:min-h-11')).toBe(true)
  })

  it('shows the decisions of this project only', async () => {
    const decision = {
      question: 'Delete the old snapshots?',
      options: ['Delete', 'Keep'],
      recommended: 'Delete',
      why: 'Nothing reads them',
      askedAt: '2027-01-01T07:00:00.000Z',
      askedBy: 's-1',
      answer: null,
    }
    serveFactory({
      'factory.read': () => factoryViewFixture(),
      'factory.list': () => ({
        projects: [],
        decisions: [
          { ...factoryItemFixture({ decision }), projectName: 'Harbor Hosting' },
          {
            ...factoryItemFixture({
              projectId: 'other',
              number: 3,
              decision: { ...decision, question: 'Another project?' },
            }),
            projectName: 'Northwind',
          },
        ],
      }),
    })
    const host = await mountRoute()

    expect(host.textContent).toContain('1 decision waiting')
    expect(host.textContent).toContain('Delete the old snapshots?')
    expect(host.textContent).not.toContain('Another project?')
  })

  it('says a factory that is off keeps its work, and links to turning it on', async () => {
    serveFactory({ 'factory.read': () => factoryViewFixture({ factory: { enabled: false } }) })
    const host = await mountRoute()

    expect(host.textContent).toContain('Factory is off')
    expect(host.querySelector('a[href="/factory/harbor/settings"]')).not.toBeNull()
  })

  it('shows the setup screen for a project with no factory', async () => {
    serveFactory({ 'factory.read': () => factoryNewViewFixture() })
    const host = await mountRoute()

    expect(host.textContent).toContain('Set up Factory for Harbor Hosting')
    expect(host.querySelector('[aria-label="Factory settings"]')).toBeNull()
  })

  it('says the factory is not available when the API is older than the page', async () => {
    serveFactory({
      'factory.read': () =>
        trpcFailure({ status: 404, message: 'No procedure found on path "factory.read"' }),
    })
    const host = await mountRoute()

    expect(host.textContent).toContain('Factory isn’t available yet')
  })

  it('says why a project could not load', async () => {
    serveFactory({
      'factory.read': () => trpcFailure({ status: 404, message: 'project not found' }),
    })
    const host = await mountRoute()

    expect(host.textContent).toContain('Couldn’t load this project')
    expect(host.textContent).toContain('project not found')
  })
})
