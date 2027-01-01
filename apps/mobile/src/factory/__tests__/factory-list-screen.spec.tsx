import type { FactoryListOutput } from '@dltech/atlas-protocol'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act, createElement, type ReactNode } from 'react'

import {
  expoRouterMock,
  lucideNativeMock,
  reactNativeMock,
  uiNativeMock,
} from '../../thread/__tests__/react-native-mock'

const listed: FactoryListOutput = {
  projects: [
    {
      projectId: 'p1',
      projectName: 'Harbor',
      factory: { enabled: true },
      shipped: 2,
      inReview: 0,
      decisions: 0,
      nextRunAt: null,
      failedJobs: [],
      lastRuns: [],
    },
  ],
  decisions: [],
  decisionsTotal: 0,
}

let answer: () => Promise<FactoryListOutput> = async () => listed
const client = { list: () => answer(), routines: { list: async () => [] } }
const visit = { since: null }

const Children = ({ children }: { children?: ReactNode }) => createElement('div', null, children)

mock.module('react-native', reactNativeMock)
mock.module('lucide-react-native', lucideNativeMock)
mock.module('expo-router', expoRouterMock)
mock.module('@dltech/atlas-ui-native', () => ({
  ...uiNativeMock(),
  CardList: Children,
  CardRow: Children,
}))
mock.module('../../auth/auth-provider', () => ({ useAuth: () => ({ api: null }) }))
mock.module('../../backlog/use-backlog-client', () => ({ useBacklogClient: () => null }))
mock.module('../../layout/tab-scroll', () => ({ TabScroll: Children }))
mock.module('../use-factory-client', () => ({ useFactoryClient: () => client }))
mock.module('../../backlog/use-backlog-live', () => ({ useBacklogLive: () => undefined }))
mock.module('../../skills/use-reload-on-focus', () => ({ useReloadOnFocus: () => undefined }))
mock.module('../../routines/use-routine-run-watch', () => ({ useRoutineRunWatch: () => null }))
mock.module('../../routine-parts/use-visit', () => ({ useVisit: () => visit }))

const { FactoryListScreen } = await import('../list/factory-list-screen')
const { notifyRoutinesChanged } = await import('../../routines/routine-changes')

const CALM = 'No decisions waiting'
const STALE = 'could not be refreshed'
const RETRY = 'button[aria-label="Could not refresh. Try again"]'

const offline = async (): Promise<FactoryListOutput> => {
  throw new Error('offline')
}

const mounted = async () => {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  const root = createRoot(host)
  await act(async () => root.render(<FactoryListScreen />))
  await act(async () => {})
  return {
    text: () => host.textContent ?? '',
    push: async () => {
      await act(async () => notifyRoutinesChanged())
      await act(async () => {})
    },
    retry: async () => {
      await act(async () => host.querySelector<HTMLButtonElement>(RETRY)?.click())
      await act(async () => {})
    },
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

describe('the factory list after a refresh failed', () => {
  it('keeps the projects, says so, and does not claim that nothing waits', async () => {
    answer = async () => listed
    const screen = await mounted()
    expect(screen.text()).toContain(CALM)

    answer = offline
    await screen.push()

    expect(screen.text()).toContain(STALE)
    expect(screen.text()).toContain('Harbor')
    expect(screen.text()).not.toContain(CALM)

    answer = async () => listed
    await screen.retry()

    expect(screen.text()).not.toContain(STALE)
    expect(screen.text()).toContain(CALM)
    await screen.unmount()
  })

  it('keeps saying so while the next refresh is still running', async () => {
    answer = async () => listed
    const screen = await mounted()
    answer = offline
    await screen.push()

    answer = () => new Promise<never>(() => {})
    await screen.push()

    expect(screen.text()).toContain(STALE)
    expect(screen.text()).not.toContain(CALM)
    await screen.unmount()
  })

  it('stays calm while a refresh after a good answer is still running', async () => {
    answer = async () => listed
    const screen = await mounted()

    answer = () => new Promise<never>(() => {})
    await screen.push()

    expect(screen.text()).toContain(CALM)
    expect(screen.text()).not.toContain(STALE)
    await screen.unmount()
  })
})
