import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import * as realNavigation from 'next/navigation'
import type { ReactNode } from 'react'

import { trpcFailure } from '@/features/threads/data/__tests__/trpc-fake'

import { factoryJobFixture, factoryRunFixture, factoryViewFixture } from '../factory-fixtures'
import {
  buttonIn,
  mountFactory,
  press,
  refreshFactoryPage,
  serveFactory,
  unmountFactory,
} from './factory-dom'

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

const STALE = 'could not be refreshed'

const listed = () => ({
  projects: [
    {
      projectId: 'harbor',
      projectName: 'Harbor Hosting',
      factory: { enabled: true },
      shipped: 2,
      inReview: 0,
      decisions: 0,
      nextRunAt: '2027-01-02T07:00:00.000Z',
      failedJobs: [],
      lastRuns: [],
    },
  ],
  decisions: [],
  decisionsTotal: 0,
})

const viewed = () =>
  factoryViewFixture({
    shipped: [],
    jobs: [factoryJobFixture({ lastRun: factoryRunFixture() })],
  })

const serve = () => {
  const down = new Set<string>()
  const pending = new Set<string>()
  const replyOf = (procedure: string, value: () => unknown) => () => {
    if (pending.has(procedure)) return new Response(new ReadableStream())
    if (down.has(procedure)) return trpcFailure({ status: 500, message: 'the database is busy' })
    return value()
  }
  serveFactory({
    'factory.list': replyOf('factory.list', listed),
    'factory.read': replyOf('factory.read', viewed),
    'routines.list': () => ({ routines: [] }),
    'routines.runs': () => ({ runs: [] }),
  })
  return { down, pending }
}

const PAGES: {
  name: string
  element: () => Promise<ReactNode>
  reads: readonly string[]
  kept: string
  calm: string | null
}[] = [
  {
    name: 'the project page',
    element: async () => {
      const { FactoryProjectRoute } = await import('../factory-project-route')
      return <FactoryProjectRoute />
    },
    reads: ['factory.list', 'factory.read'],
    kept: 'Test health',
    calm: 'Nothing needs your attention',
  },
  {
    name: 'the job page',
    element: async () => {
      const { FactoryJobRoute } = await import('../factory-job-route')
      return <FactoryJobRoute />
    },
    reads: ['factory.list', 'factory.read'],
    kept: 'Test health',
    calm: null,
  },
  {
    name: 'the overview',
    element: async () => {
      const { FactoryOverviewRoute } = await import('../factory-overview-route')
      return <FactoryOverviewRoute />
    },
    reads: ['factory.list'],
    kept: 'Harbor Hosting',
    calm: 'No decisions waiting',
  },
  {
    name: 'the sidebar',
    element: async () => {
      const { FactorySidebarList } = await import('../factory-sidebar-list')
      return <FactorySidebarList activeProjectId={null} />
    },
    reads: ['factory.list'],
    kept: 'Harbor Hosting',
    calm: null,
  },
]

for (const page of PAGES) {
  describe(`${page.name} after a refresh failed`, () => {
    for (const read of page.reads) {
      it(`keeps what it had, says so, and recovers on retry: ${read}`, async () => {
        const server = serve()
        const host = await mountFactory(await page.element())
        expect(host.textContent).not.toContain(STALE)
        if (page.calm !== null) expect(host.textContent).toContain(page.calm)

        server.down.add(read)
        await refreshFactoryPage()

        expect(host.textContent).toContain(STALE)
        expect(host.textContent).toContain(page.kept)
        if (page.calm !== null) expect(host.textContent).not.toContain(page.calm)

        server.down.delete(read)
        await press(buttonIn(host, 'Try again'))

        expect(host.textContent).not.toContain(STALE)
        if (page.calm !== null) expect(host.textContent).toContain(page.calm)
      })
    }

    it('keeps saying so while the retry is still running', async () => {
      const server = serve()
      const host = await mountFactory(await page.element())
      server.down.add('factory.list')
      await refreshFactoryPage()

      server.pending.add('factory.list')
      await press(buttonIn(host, 'Try again'))

      expect(host.textContent).toContain(STALE)
      if (page.calm !== null) expect(host.textContent).not.toContain(page.calm)
    })
  })
}
