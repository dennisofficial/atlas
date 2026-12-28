import type { McpTaskRow, McpTaskUpdate } from '@dltech/atlas-control'
import { EMcpTaskEndReason, EMcpTaskOutcome, EMcpTaskStatus } from '@dltech/atlas-core'
import { EMPTY_MCP_CONTROL, EMcpToken, type McpToken } from '@dltech/atlas-plugin-sdk'
import { beforeEach, describe, expect, it } from 'bun:test'

import { checkMcpTask, type McpTaskCheckDeps } from '../check'

const SERVER_URL = 'https://mcp.test/mcp'
const STARTED_AT = '2026-12-28T10:00:00.000Z'
const NOW = Date.parse('2026-12-28T10:01:00.000Z')

const DISCOVER = {
  resultType: 'complete',
  supportedVersions: ['2026-07-28'],
  capabilities: { extensions: { 'io.modelcontextprotocol/tasks': {} }, tools: {} },
  ttlMs: 0,
  cacheScope: 'private',
  _meta: { 'io.modelcontextprotocol/serverInfo': { name: 's', version: '1' } },
}

const rowOf = (over: Partial<McpTaskRow> = {}): McpTaskRow => ({
  id: 'task-row-1',
  sessionId: 'session-1',
  threadId: 'thread-1',
  toolCallId: 'call-1',
  server: 'docs',
  serverUrl: SERVER_URL,
  tool: 'search',
  serverTaskId: 'server-task-1',
  discover: DISCOVER,
  status: EMcpTaskStatus.Working,
  statusMessage: null,
  startedAt: STARTED_AT,
  pollIntervalMs: 2_000,
  nextPollAt: new Date(NOW - 1).toISOString(),
  leaseOwner: 'owner-1',
  leaseUntil: new Date(NOW + 60_000).toISOString(),
  failingSince: null,
  cancelPending: false,
  endedAt: null,
  outcome: null,
  ...over,
})

type Answer = { status: string; result?: unknown; statusMessage?: string; pollIntervalMs?: number }
type Captured = { headers: Record<string, string>; body: Record<string, unknown> }

const stubFetch = (
  answer: (taskId: string) => Answer | { error: number },
): { requests: Captured[]; restore: () => void } => {
  const original = globalThis.fetch
  const requests: Captured[] = []
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    const body =
      typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {}
    requests.push({
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
      body,
    })
    const params = body['params'] as { taskId?: string } | undefined
    const answered = answer(params?.taskId ?? '')
    if ('error' in answered)
      return Response.json({
        jsonrpc: '2.0',
        id: body['id'],
        error: { code: answered.error, message: 'Task not found' },
      })
    return Response.json({
      jsonrpc: '2.0',
      id: body['id'],
      result: {
        resultType: 'complete',
        taskId: params?.taskId,
        status: answered.status,
        createdAt: STARTED_AT,
        lastUpdatedAt: STARTED_AT,
        ttlMs: 3_600_000,
        ...(answered.pollIntervalMs === undefined
          ? {}
          : { pollIntervalMs: answered.pollIntervalMs }),
        ...(answered.statusMessage === undefined ? {} : { statusMessage: answered.statusMessage }),
        ...(answered.result === undefined ? {} : { result: answered.result }),
        _meta: { 'io.modelcontextprotocol/serverInfo': { name: 's', version: '1' } },
      },
    })
  }) as typeof globalThis.fetch
  return {
    requests,
    restore: () => {
      globalThis.fetch = original
    },
  }
}

const harnessOf = (args: { token?: () => Promise<McpToken> } = {}) => {
  const updates: McpTaskUpdate[] = []
  const finished: Parameters<McpTaskCheckDeps['plane']['finishMcpTask']>[0][] = []
  const announced: string[] = []
  const token = args.token ?? (async () => ({ kind: EMcpToken.Granted, accessToken: 'token-1' }))
  const deps: McpTaskCheckDeps = {
    plane: {
      updateMcpTask: async (update) => {
        updates.push(update)
        return true
      },
      finishMcpTask: async (params) => {
        finished.push(params)
        return true
      },
      announceSession: async ({ sessionId }) => {
        announced.push(sessionId)
      },
    },
    config: {
      read: async () => ({
        rows: [
          {
            source: 'user',
            spec: { name: 'docs', transport: { kind: 'http', url: SERVER_URL } },
          },
        ],
        rejections: [],
      }),
    },
    mcp: { of: () => ({ ...EMPTY_MCP_CONTROL, token: async () => await token() }) },
    now: () => NOW,
  }
  return { deps, updates, finished, announced }
}

describe('one check of a claimed MCP task', () => {
  let fetched: ReturnType<typeof stubFetch> | undefined

  beforeEach(() => {
    fetched?.restore()
    fetched = undefined
  })

  it('ends a completed task with the result as the text the thread reads', async () => {
    fetched = stubFetch(() => ({
      status: 'completed',
      result: { resultType: 'complete', content: [{ type: 'text', text: 'timed completion' }] },
    }))
    try {
      const harness = harnessOf()
      await checkMcpTask({ task: rowOf(), owner: 'owner-1', deps: harness.deps })

      expect(harness.finished).toHaveLength(1)
      expect(harness.finished[0]).toMatchObject({
        taskId: 'task-row-1',
        leaseOwner: 'owner-1',
        outcome: EMcpTaskOutcome.Completed,
        reason: EMcpTaskEndReason.Answered,
        text: 'timed completion',
        resultFailed: false,
      })
      expect(harness.updates).toEqual([])
    } finally {
      fetched.restore()
    }
  })

  it('ends a completed task whose result carries isError as a failed task', async () => {
    fetched = stubFetch(() => ({
      status: 'completed',
      result: {
        resultType: 'complete',
        isError: true,
        content: [{ type: 'text', text: 'the index is corrupt' }],
      },
    }))
    try {
      const harness = harnessOf()
      await checkMcpTask({ task: rowOf(), owner: 'owner-1', deps: harness.deps })

      expect(harness.finished[0]).toMatchObject({
        outcome: EMcpTaskOutcome.Completed,
        resultFailed: true,
      })
      expect(harness.finished[0]?.text).toContain('reported that this task failed')
    } finally {
      fetched.restore()
    }
  })

  it('keeps a working task open, announces only a changed message, and honours the server cadence', async () => {
    fetched = stubFetch(() => ({
      status: 'working',
      statusMessage: 'indexing page 3',
      pollIntervalMs: 5_000,
    }))
    try {
      const harness = harnessOf()
      await checkMcpTask({ task: rowOf(), owner: 'owner-1', deps: harness.deps })
      await checkMcpTask({
        task: rowOf({ statusMessage: 'indexing page 3' }),
        owner: 'owner-1',
        deps: harness.deps,
      })

      expect(harness.announced).toEqual(['session-1'])
      expect(harness.updates[0]).toMatchObject({
        status: EMcpTaskStatus.Working,
        statusMessage: 'indexing page 3',
        pollIntervalMs: 5_000,
        nextPollAt: new Date(NOW + 5_000).toISOString(),
        failingSince: null,
        releaseLease: true,
      })
      expect(harness.finished).toEqual([])
    } finally {
      fetched.restore()
    }
  })

  it('keeps the task open with the reason when the token is unavailable, then polls with the fresh one', async () => {
    fetched = stubFetch(() => ({ status: 'working' }))
    let tokens = 0
    try {
      const harness = harnessOf({
        token: async () => {
          tokens += 1
          return tokens === 1
            ? { kind: EMcpToken.Unavailable, reason: 'the grant expired' }
            : { kind: EMcpToken.Granted, accessToken: 'fresh-token' }
        },
      })
      await checkMcpTask({ task: rowOf(), owner: 'owner-1', deps: harness.deps })
      expect(fetched.requests).toEqual([])
      expect(harness.updates[0]).toMatchObject({
        statusMessage: 'the grant expired',
        nextPollAt: new Date(NOW + 30_000).toISOString(),
      })

      await checkMcpTask({
        task: rowOf({ failingSince: new Date(NOW).toISOString() }),
        owner: 'owner-1',
        deps: harness.deps,
      })
      expect(fetched.requests).toHaveLength(1)
      expect(fetched.requests[0]?.headers['authorization']).toBe('Bearer fresh-token')
      expect(fetched.requests[0]?.body['method']).toBe('tasks/get')
    } finally {
      fetched.restore()
    }
  })

  it('backs off and remembers the first unknown answer, then gives up after the grace', async () => {
    fetched = stubFetch(() => ({ error: -32602 }))
    try {
      const harness = harnessOf()
      await checkMcpTask({ task: rowOf(), owner: 'owner-1', deps: harness.deps })

      expect(harness.updates[0]).toMatchObject({
        statusMessage: 'the server does not know this task yet',
        nextPollAt: new Date(NOW + 30_000).toISOString(),
        failingSince: new Date(NOW).toISOString(),
      })

      await checkMcpTask({
        task: rowOf({ failingSince: new Date(NOW - 6 * 60_000).toISOString() }),
        owner: 'owner-1',
        deps: harness.deps,
      })
      expect(harness.finished[0]).toMatchObject({
        outcome: EMcpTaskOutcome.Unknown,
        reason: EMcpTaskEndReason.Unknown,
      })
    } finally {
      fetched.restore()
    }
  })

  it('ends a task whose server was removed without asking it anything', async () => {
    fetched = stubFetch(() => ({ status: 'working' }))
    try {
      const harness = harnessOf()
      const deps: McpTaskCheckDeps = {
        ...harness.deps,
        config: { read: async () => ({ rows: [], rejections: [] }) },
      }
      await checkMcpTask({ task: rowOf(), owner: 'owner-1', deps })

      expect(fetched.requests).toEqual([])
      expect(harness.finished[0]).toMatchObject({
        outcome: EMcpTaskOutcome.Unknown,
        reason: EMcpTaskEndReason.ServerGone,
      })
    } finally {
      fetched.restore()
    }
  })
})
