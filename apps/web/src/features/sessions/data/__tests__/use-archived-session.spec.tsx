import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'
import type { Root } from 'react-dom/client'

import type { SessionSummary } from '@dltech/atlas-protocol'

import { createTestQueryClient, TestQueryProvider } from '@/lib/__tests__/query-test-provider'

const calls: string[] = []
const summaries: Record<string, SessionSummary | null> = {}
const behaviors: Record<string, 'ok' | 'pending' | 'error'> = {}

const archiveApi = { ...(await import('../archived-sessions-api')) }
mock.module('../archived-sessions-api', () => ({
  ...archiveApi,
  ARCHIVED_PAGE_SIZE: 25,
  ARCHIVED_SEARCH_LIMIT: 50,
  listArchivedSessions: async () => ({ sessions: [] }),
  restoreSession: async () => undefined,
  fetchSessionSummary: async (sessionId: string) => {
    calls.push(sessionId)
    const behavior = behaviors[sessionId] ?? 'ok'
    if (behavior === 'pending') return await new Promise<SessionSummary | null>(() => undefined)
    if (behavior === 'error') throw new Error('summary request failed')
    return summaries[sessionId] ?? null
  },
}))

const { EArchivedSessionState, useArchivedSession } = await import('../use-archived-session')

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
type Result = ReturnType<typeof useArchivedSession>
let result: Result | null = null

function Probe(args: { sessionId: string; listed: SessionSummary | undefined }) {
  result = useArchivedSession(args)
  return null
}

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  mock.module('../archived-sessions-api', () => archiveApi)
  await unregisterDom()
})

afterEach(async () => {
  const mounted = root
  if (mounted !== null) await act(async () => mounted.unmount())
  root = null
  container?.remove()
  container = null
  result = null
  calls.length = 0
  for (const key of Object.keys(behaviors)) delete behaviors[key]
})

const settle = (ms = 30) =>
  act(async () => void (await new Promise((done) => setTimeout(done, ms))))

async function mount(args: { sessionId: string; listed: SessionSummary | undefined }) {
  const { createRoot } = await import('react-dom/client')
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(async () =>
    root?.render(
      <TestQueryProvider client={createTestQueryClient()}>
        <Probe {...args} />
      </TestQueryProvider>,
    ),
  )
  await settle()
}

describe('useArchivedSession', () => {
  it('reads the live summary without asking the API', async () => {
    await mount({ sessionId: 'ses-1', listed: summaryOf({ sessionId: 'ses-1' }) })

    expect(result?.state).toBe(EArchivedSessionState.Ready)
    expect(result?.archived).toBe(true)
    expect(result?.sandboxRemoved).toBe(false)
    expect(calls).toEqual([])
  })

  it('resolves a session missing from the live feed, and a missing row is not archived', async () => {
    summaries['ses-1'] = summaryOf({ sessionId: 'ses-1', sandboxRemoved: true })
    await mount({ sessionId: 'ses-1', listed: undefined })

    expect(calls).toEqual(['ses-1'])
    expect(result?.state).toBe(EArchivedSessionState.Ready)
    expect(result?.archived).toBe(true)
    expect(result?.sandboxRemoved).toBe(true)

    summaries['ses-2'] = null
    await mount({ sessionId: 'ses-2', listed: undefined })

    expect(result?.state).toBe(EArchivedSessionState.Missing)
    expect(result?.archived).toBe(false)
    expect(result?.summary).toBeUndefined()
  })

  it('does not treat an unresolved direct link as live while it loads', async () => {
    behaviors['ses-3'] = 'pending'
    await mount({ sessionId: 'ses-3', listed: undefined })

    expect(calls).toEqual(['ses-3'])
    expect(result?.state).toBe(EArchivedSessionState.Loading)
    expect(result?.archived).toBe(false)
    expect(result?.summary).toBeUndefined()
  })

  it('reports an error instead of a live session, and retries the lookup', async () => {
    behaviors['ses-4'] = 'error'
    await mount({ sessionId: 'ses-4', listed: undefined })

    expect(result?.state).toBe(EArchivedSessionState.Error)

    delete behaviors['ses-4']
    summaries['ses-4'] = summaryOf({ sessionId: 'ses-4', archivedAt: null })
    await act(async () => result?.retry())
    await settle()

    expect(result?.state).toBe(EArchivedSessionState.Ready)
    expect(result?.archived).toBe(false)
    expect(result?.summary?.archivedAt).toBeNull()
  })
})
