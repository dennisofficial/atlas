import { createApiClient } from '@dltech/atlas-api-router'
import { unwrappedBodyOf } from '@dltech/atlas-api-router/testing'
import { EBacklogState } from '@dltech/atlas-core'
import type { BacklogItemView } from '@dltech/atlas-protocol'

import { backlogApi } from '../backlog-api'

export const DECISION = {
  question: 'Keep the old column?',
  options: ['Keep it', 'Drop it'],
  recommended: 'Drop it',
  why: 'Nothing reads it.',
  askedAt: '2026-12-30T10:00:00.000Z',
  askedBy: 'ses_ask',
  answer: null,
}

export const itemOf = (over: Partial<BacklogItemView> = {}): BacklogItemView => ({
  projectId: 'p1',
  number: 1,
  title: 'Flaky spec',
  routineId: null,
  problem: 'It fails one run in ten.',
  evidence: '',
  report: '',
  position: 1,
  state: EBacklogState.Found,
  reason: null,
  basis: null,
  sessionId: null,
  claimedAt: null,
  foundBySessionId: null,
  lastSessionId: null,
  area: [],
  pullRequest: null,
  decision: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  closedAt: null,
  routineName: null,
  holderTitle: null,
  sessions: { found: null, asked: null, worked: null },
  ...over,
})

export type TRequest = { route: string; input: unknown }

export const setupBacklog = (responses: Record<string, unknown>) => {
  const requests: TRequest[] = []
  const fetchFn: typeof fetch = Object.assign(
    async (target: string | URL | Request, init?: RequestInit) => {
      const url = new URL(String(target))
      const route = url.pathname.split('/').at(-1) ?? ''
      const body = init?.body ? JSON.parse(String(init.body)) : null
      const input = url.searchParams.has('input')
        ? JSON.parse(url.searchParams.get('input') ?? '{}')
        : unwrappedBodyOf(body)
      requests.push({ route, input })
      return Response.json({ result: { data: responses[route] ?? null } })
    },
    { preconnect: () => undefined },
  )
  return {
    requests,
    client: backlogApi({ api: createApiClient({ baseUrl: 'https://test.example', fetchFn }) }),
  }
}
