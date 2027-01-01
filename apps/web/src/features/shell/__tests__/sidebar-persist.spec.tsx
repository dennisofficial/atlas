import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { dehydrate, QueryClient, type Query } from '@tanstack/react-query'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { renderToString } from 'react-dom/server'

import { memorySessionLog } from '@dltech/atlas-client/stream'
import type { SessionSummary } from '@dltech/atlas-protocol'
import type { Project } from '@dltech/atlas-wire/web'

import { agoIso, projectOf } from './fixtures'

type Pending<T> = { resolve: (value: T) => void }[]

const PERSIST_THROTTLE_MS = 1000

let pendingProjects: Pending<Project[]> = []
let pendingSessions: Pending<SessionSummary[]> = []

const realProjectsApi = { ...(await import('@/features/projects/data/projects-api')) }
mock.module('@/features/projects/data/projects-api', () => ({
  ...realProjectsApi,
  fetchProjects: () =>
    new Promise<Project[]>((resolve) => {
      pendingProjects.push({ resolve })
    }),
}))

const realSessionsApi = { ...(await import('@/features/sessions/data/sessions-api')) }
mock.module('@/features/sessions/data/sessions-api', () => ({
  ...realSessionsApi,
  fetchSessions: () =>
    new Promise<SessionSummary[]>((resolve) => {
      pendingSessions.push({ resolve })
    }),
}))

const realSessionStream = { ...(await import('@/features/sessions/data/session-stream')) }
mock.module('@/features/sessions/data/session-stream', () => ({
  sessionStream: () => ({
    followSessions: () => ({
      getSnapshot: () => undefined,
      subscribe: () => () => {},
      close: () => {},
    }),
  }),
  sessionLog: () => memorySessionLog(),
}))

const { CLOUD_CACHE_BUSTER, CLOUD_CACHE_KEY, restorableClientOf, shouldPersistQuery } =
  await import('@/lib/cloud-cache')
const { PROJECTS_KEY, SESSION_QUERY_KEY, SESSIONS_KEY } = await import('@/lib/cloud-keys')
const { PersistedQueryProvider } = await import('@/lib/query-provider')
const { initAnalytics, resetAnalyticsForTests } = await import('@/lib/analytics/analytics')
const { recordPageLoad, resetAppLoadForTests } = await import('@/lib/analytics/app-load')
const { useShellEntries } = await import('../use-shell-entries')

const roots: Root[] = []

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  mock.module('@/features/projects/data/projects-api', () => realProjectsApi)
  mock.module('@/features/sessions/data/sessions-api', () => realSessionsApi)
  mock.module('@/features/sessions/data/session-stream', () => realSessionStream)
  await unregisterDom()
})

beforeEach(() => {
  window.localStorage.clear()
  pendingProjects = []
  pendingSessions = []
})

afterEach(async () => {
  for (const root of roots.splice(0)) await act(async () => root.unmount())
  document.body.innerHTML = ''
  resetAppLoadForTests()
  resetAnalyticsForTests()
})

const summary = (sessionId: string): SessionSummary => ({
  sessionId,
  projectId: 'p1',
  title: sessionId,
  naming: false,
  mainThreadId: `thr-${sessionId}`,
  model: { ref: 'anthropic/claude-opus-5-5', effort: 'high', fast: false },
  createdAt: agoIso(5),
  updatedAt: agoIso(2),
  archivedAt: null,
})

const access = (userId: string | null) =>
  userId === null
    ? null
    : { name: 'Ada', email: 'ada@example.com', image: null, active: true, userId }

function persistEarlierPage(args: {
  userId: string | null
  sessions: SessionSummary[]
  persistAll?: boolean
}) {
  const earlier = { updatedAt: performance.timeOrigin - 60_000 }
  const client = new QueryClient()
  client.setQueryData([SESSION_QUERY_KEY], { value: access(args.userId) }, earlier)
  client.setQueryData([PROJECTS_KEY], { value: [projectOf('p1')] }, earlier)
  client.setQueryData([SESSIONS_KEY], args.sessions, earlier)
  const shouldDehydrateQuery = args.persistAll === true ? () => true : shouldPersistQuery(client)
  window.localStorage.setItem(
    CLOUD_CACHE_KEY,
    JSON.stringify({
      timestamp: Date.now(),
      buster: CLOUD_CACHE_BUSTER,
      clientState: dehydrate(client, { shouldDehydrateQuery }),
    }),
  )
}

function ShellProbe() {
  const query = useShellEntries()
  if (query.data === undefined) return <p>{query.state}</p>
  const titles = query.data.entries.flatMap((entry) =>
    entry.sessions.map((session) => session.mainThread.title),
  )
  return <p>{titles.join(',') || 'empty'}</p>
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

async function mount(client: QueryClient = new QueryClient()) {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  roots.push(root)
  await act(async () => {
    root.render(
      <PersistedQueryProvider client={client}>
        <ShellProbe />
      </PersistedQueryProvider>,
    )
    await tick()
    await tick()
  })
  return { container, client }
}

async function answer(sessions: SessionSummary[]) {
  await act(async () => {
    for (const pending of pendingProjects) pending.resolve([projectOf('p1')])
    for (const pending of pendingSessions) pending.resolve(sessions)
    await tick()
    await tick()
  })
}

describe('persisted sidebar', () => {
  it('paints the sidebar of an earlier page before the network answers', async () => {
    persistEarlierPage({ userId: 'u1', sessions: [summary('ses-cached')] })
    const { container } = await mount()
    expect(container.textContent).toBe('ses-cached')
    expect(pendingProjects).toHaveLength(1)
    expect(pendingSessions).toHaveLength(1)
    await answer([summary('ses-live')])
    expect(container.textContent).toBe('ses-live')
  })

  it('restores nothing that a signed-out account left behind', async () => {
    persistEarlierPage({ userId: null, sessions: [summary('ses-cached')], persistAll: true })
    const { container } = await mount()
    expect(container.textContent).toBe('loading')
    await answer([summary('ses-live')])
    expect(container.textContent).toBe('ses-live')
  })

  it('saves the sidebar of a signed-in account for the next load', async () => {
    const client = new QueryClient()
    client.setQueryData([SESSION_QUERY_KEY], { value: access('u1') })
    await mount(client)
    await answer([summary('ses-live')])
    await act(async () => new Promise((resolve) => setTimeout(resolve, PERSIST_THROTTLE_MS + 100)))
    const saved = window.localStorage.getItem(CLOUD_CACHE_KEY)
    expect(saved).not.toBeNull()
    const restored = restorableClientOf(JSON.parse(saved ?? '{}'))
    const keyOf = (query: Pick<Query, 'queryKey'>) => query.queryKey[0]
    expect(restored.clientState.queries.map(keyOf).sort()).toEqual(
      [PROJECTS_KEY, SESSION_QUERY_KEY, SESSIONS_KEY].sort(),
    )
  })

  it('renders no cache on the server', () => {
    persistEarlierPage({ userId: 'u1', sessions: [summary('ses-cached')] })
    const html = renderToString(
      <PersistedQueryProvider client={new QueryClient()}>
        <ShellProbe />
      </PersistedQueryProvider>,
    )
    expect(html).toContain('loading')
    expect(html).not.toContain('ses-cached')
  })
})

describe('app_loaded sidebar_source', () => {
  const recordLoads = () => {
    const captured: Record<string, unknown>[] = []
    initAnalytics({
      enabled: true,
      client: {
        capture: (_event, props) => captured.push(props),
        identify: () => {},
        reset: () => {},
        captureException: () => {},
      },
    })
    recordPageLoad({ startTime: 0, responseStart: 1, domContentLoadedEventEnd: 2, loadEventEnd: 3 })
    return captured
  }

  it('reports a sidebar painted from the cache', async () => {
    const captured = recordLoads()
    persistEarlierPage({ userId: 'u1', sessions: [summary('ses-cached')] })
    await mount()
    expect(captured[0]?.sidebar_source).toBe('cache')
  })

  it('reports a sidebar painted from the network', async () => {
    const captured = recordLoads()
    await mount()
    expect(captured).toHaveLength(0)
    await answer([summary('ses-live')])
    expect(captured[0]?.sidebar_source).toBe('network')
  })
})
