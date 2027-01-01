import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import * as realNavigation from 'next/navigation'

import { ESessionStatus } from '@dltech/atlas-core'

import { trpcFailure } from '@/features/threads/data/__tests__/trpc-fake'

import {
  factoryItemFixture,
  factoryJobFixture,
  factoryRunFixture,
  factoryViewFixture,
} from '../factory-fixtures'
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

const CALM = 'Nothing needs your attention'

const asking = {
  ...factoryItemFixture({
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

const refused = () => trpcFailure({ status: 400, message: 'the database is busy' })

const quietView = () => factoryViewFixture({ shipped: [] })

const ROUTES = [
  {
    name: 'FactoryProjectRoute',
    mount: async () => {
      const { FactoryProjectRoute } = await import('../factory-project-route')
      return mountFactory(<FactoryProjectRoute />)
    },
  },
  {
    name: 'FactoryJobRoute',
    mount: async () => {
      const { FactoryJobRoute } = await import('../factory-job-route')
      return mountFactory(<FactoryJobRoute />)
    },
  },
]

for (const route of ROUTES) {
  describe(`${route.name} before the decisions are known`, () => {
    const serve = (list: () => unknown) =>
      serveFactory({
        'factory.read': quietView,
        'factory.list': list,
        'routines.runs': () => ({ runs: [] }),
      })

    it('shows that the decisions are loading', async () => {
      serve(() => new Response(new ReadableStream()))
      const host = await route.mount()

      expect(host.querySelector('[aria-label="Loading the decisions"]')).not.toBeNull()
      expect(host.textContent).not.toContain(CALM)
    })

    it('says why the decisions could not load, and loads them on retry', async () => {
      let attempts = 0
      serve(() => (attempts++ === 0 ? refused() : { projects: [], decisions: [asking] }))
      const host = await route.mount()

      expect(host.textContent).toContain('Couldn’t load the decisions')
      expect(host.textContent).toContain('the database is busy')
      expect(host.textContent).not.toContain(CALM)

      await press(buttonIn(host, 'Try again'))

      expect(host.textContent).toContain('Delete the old snapshots?')
      expect(host.textContent).not.toContain('Couldn’t load the decisions')
    })
  })
}

describe('a factory page whose decisions failed to load', () => {
  it('still names a run that failed', async () => {
    const failed = factoryJobFixture({
      lastRun: factoryRunFixture({ state: ESessionStatus.Failed, reason: 'The sandbox stopped.' }),
    })
    serveFactory({
      'factory.read': () => factoryViewFixture({ jobs: [failed] }),
      'factory.list': refused,
    })
    const host = await ROUTES[0]?.mount()

    expect(host?.textContent).toContain('The sandbox stopped.')
    expect(host?.textContent).toContain('Couldn’t load the decisions')
  })
})
