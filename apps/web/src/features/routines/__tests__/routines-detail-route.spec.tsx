import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import * as realNavigation from 'next/navigation'

import { factoryJobFixture } from '@/features/factory/factory-fixtures'
import {
  mountFactory,
  serveFactory,
  unmountFactory,
} from '@/features/factory/__tests__/factory-dom'
import { trpcFailure } from '@/features/threads/data/__tests__/trpc-fake'

let params: Record<string, string> = {}

mock.module('next/navigation', () => ({
  ...realNavigation,
  useRouter: () => ({ push: () => {}, replace: () => {} }),
  useParams: () => params,
  usePathname: () => `/routines/${params.routineId ?? ''}`,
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

const routine = { ...factoryJobFixture({ name: 'Nightly triage' }).routine, jobKind: null }

const mountRoute = async (args: { routineId: string; list: () => unknown }) => {
  params = { routineId: args.routineId }
  serveFactory({
    'routines.list': args.list,
    'routines.runs': () => ({ runs: [] }),
    'projects.list': () => [{ id: 'harbor', name: 'Harbor Hosting' }],
    'models.list': () => ({ providers: [] }),
    'accounts.list': () => [],
  })
  const { RoutineDetailRoute } = await import('../routines-detail-route')
  return mountFactory(<RoutineDetailRoute />)
}

describe('RoutineDetailRoute', () => {
  it('shows the routine of the address', async () => {
    const host = await mountRoute({
      routineId: routine.routineId,
      list: () => ({ routines: [routine] }),
    })

    expect(host.querySelector('h1')?.textContent).toBe('Nightly triage')
  })

  it('says a routine that is not in the list is gone', async () => {
    const host = await mountRoute({ routineId: 'rt-gone', list: () => ({ routines: [routine] }) })

    expect(host.textContent).toContain('This routine is gone')
  })

  it('says the API is older than the page', async () => {
    const host = await mountRoute({
      routineId: routine.routineId,
      list: () => trpcFailure({ status: 404, message: 'No procedure found on path' }),
    })

    expect(host.textContent).toContain('Routines aren’t available yet')
    expect(host.textContent).toContain('Try again')
  })
})
