import type { McpTaskRow, McpTaskUpdate } from '@dltech/atlas-control'
import { EMcpTaskStatus } from '@dltech/atlas-core'
import { EMPTY_MCP_CONTROL, EMcpToken, type McpToken } from '@dltech/atlas-plugin-sdk'

import type { McpTaskCheckDeps } from '../check'

export const SERVER_URL = 'https://mcp.test/mcp'
export const STARTED_AT = '2026-12-28T10:00:00.000Z'
export const NOW = Date.parse('2026-12-28T10:01:00.000Z')

const DISCOVER = {
  resultType: 'complete',
  supportedVersions: ['2026-07-28'],
  capabilities: { extensions: { 'io.modelcontextprotocol/tasks': {} }, tools: {} },
  ttlMs: 0,
  cacheScope: 'private',
  _meta: { 'io.modelcontextprotocol/serverInfo': { name: 's', version: '1' } },
}

export const rowOf = (over: Partial<McpTaskRow> = {}): McpTaskRow => ({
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
  link: null,
  linkAnswer: null,
  startedAt: STARTED_AT,
  pollIntervalMs: 2_000,
  nextPollAt: new Date(NOW - 1).toISOString(),
  leaseOwner: 'owner-1',
  leaseUntil: new Date(NOW + 60_000).toISOString(),
  unknownSince: null,
  cancelPending: false,
  endedAt: null,
  outcome: null,
  ...over,
})

type Answer = { status: string; result?: unknown; statusMessage?: string; pollIntervalMs?: number }
type Captured = { headers: Record<string, string>; body: Record<string, unknown> }

export const stubFetch = (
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

export const harnessOf = (args: { token?: () => Promise<McpToken>; url?: string } = {}) => {
  const updates: McpTaskUpdate[] = []
  const finished: Parameters<McpTaskCheckDeps['plane']['finishMcpTask']>[0][] = []
  const announced: string[] = []
  const url = args.url ?? SERVER_URL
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
        rows: [{ source: 'user', spec: { name: 'docs', transport: { kind: 'http', url } } }],
        rejections: [],
      }),
    },
    mcp: { of: () => ({ ...EMPTY_MCP_CONTROL, token: async () => await token() }) },
    now: () => NOW,
  }
  return { deps, updates, finished, announced }
}
