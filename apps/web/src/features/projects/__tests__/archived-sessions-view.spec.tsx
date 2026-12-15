import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'
import type { Root } from 'react-dom/client'
import * as realNavigation from 'next/navigation'

import type { SessionSummary } from '@dltech/atlas-protocol'
import type { Project } from '@dltech/atlas-wire/web'

import { createTestQueryClient, TestQueryProvider } from '@/lib/__tests__/query-test-provider'

const push = mock((_href: string) => {})
const state: {
  sessions: SessionSummary[]
  restored: string[]
  searches: (string | undefined)[]
} = { sessions: [], restored: [], searches: [] }

const navigation = { ...realNavigation }
const archiveApi = { ...(await import('@/features/sessions/data/archived-sessions-api')) }
const projectsApi = { ...(await import('@/features/projects/data/projects-api')) }
mock.module('next/navigation', () => ({
  ...realNavigation,
  useParams: () => ({ projectId: 'proj-1' }),
  useRouter: () => ({ push }),
}))

mock.module('@/features/projects/data/projects-api', () => ({
  fetchProjects: async () => [{ id: 'proj-1', name: 'Acme' } as Project],
  moveProject: async () => [],
  setProjectPhoto: async () => ({}) as Project,
  removeProjectPhoto: async () => ({}) as Project,
}))

mock.module('@/features/sessions/data/archived-sessions-api', () => ({
  ARCHIVED_PAGE_SIZE: 25,
  ARCHIVED_SEARCH_LIMIT: 50,
  archivedCursorOf: () => undefined,
  invalidateArchivedQueries: () => {},
  listArchivedSessions: async (args: { search?: string }) => {
    state.searches.push(args.search)
    const search = args.search?.toLowerCase()
    const sessions =
      search === undefined
        ? state.sessions
        : state.sessions.filter((session) =>
            `${session.title ?? ''} ${session.excerpt ?? ''}`.toLowerCase().includes(search),
          )
    return { sessions }
  },
  restoreSession: async (sessionId: string) => {
    state.restored.push(sessionId)
  },
  fetchSessionSummary: async () => undefined,
}))

const { ArchivedSessionsView } = await import('../archived-sessions-view')

const summaryOf = (args: Partial<SessionSummary> & { sessionId: string }): SessionSummary =>
  ({
    projectId: 'proj-1',
    title: null,
    naming: false,
    mainThreadId: args.sessionId,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-14T10:00:00.000Z',
    archivedAt: '2026-12-14T09:00:00.000Z',
    model: { kind: 'pinned', ref: 'claude' },
    ...args,
  }) as SessionSummary

let root: Root | null = null
let container: HTMLDivElement | null = null

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  mock.module('next/navigation', () => navigation)
  mock.module('@/features/sessions/data/archived-sessions-api', () => archiveApi)
  mock.module('@/features/projects/data/projects-api', () => projectsApi)
  await unregisterDom()
})

afterEach(async () => {
  const mounted = root
  if (mounted !== null) await act(async () => mounted.unmount())
  root = null
  container?.remove()
  container = null
  state.restored = []
  state.searches = []
})

const settle = (ms = 40) =>
  act(async () => void (await new Promise((done) => setTimeout(done, ms))))

async function mount() {
  const { createRoot } = await import('react-dom/client')
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(async () =>
    root?.render(
      <TestQueryProvider client={createTestQueryClient()}>
        <ArchivedSessionsView />
      </TestQueryProvider>,
    ),
  )
  await settle()
}

const rowTexts = () => [...document.querySelectorAll('li')].map((row) => row.textContent ?? '')

const restoreButtonOf = (name: string) =>
  document.querySelector<HTMLButtonElement>(`[aria-label="Restore ${name}"]`)

describe('ArchivedSessionsView', () => {
  it('lists the archived chats of the project with title, excerpt and date', async () => {
    state.sessions = [
      summaryOf({
        sessionId: 'ses-1',
        title: 'Weekly release notes',
        excerpt: 'Check the release details',
      }),
    ]
    await mount()

    expect(document.body.textContent).toContain('Acme')
    expect(rowTexts()).toHaveLength(1)
    expect(rowTexts()[0]).toContain('Weekly release notes')
    expect(rowTexts()[0]).toContain('Check the release details')
    expect(rowTexts()[0]).toContain('Archived')
    expect(restoreButtonOf('Weekly release notes')).not.toBeNull()
  })

  it('links each chat to its session and opens it after restore', async () => {
    state.sessions = [summaryOf({ sessionId: 'ses-1', title: 'Weekly release notes' })]
    await mount()

    const link = document.querySelector('a[href="/sessions/ses-1"]')
    expect(link).not.toBeNull()

    await act(async () => restoreButtonOf('Weekly release notes')?.click())
    await settle()

    expect(state.restored).toEqual(['ses-1'])
    expect(push).toHaveBeenCalledWith('/sessions/ses-1')
  })

  it('says what the archive holds when the project has none', async () => {
    state.sessions = []
    await mount()

    expect(document.body.textContent).toContain('No archived chats in Acme.')
  })
})
