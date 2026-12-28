import { ControlPlane } from '@dltech/atlas-control'
import { PostgresControlStore } from '@dltech/atlas-control/postgres'
import { type JsonValue } from '@dltech/atlas-core'
import { LogPort } from '@dltech/atlas-observability'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { describe, expect, it } from 'bun:test'

import { seedOwner, cipher, sealed } from '../../config/__tests__/config-reader.fixture'
import { MCP_SERVER_COLUMNS } from '../../../_lib/mcp-server-columns'
import { mcpControlOf, offlineMacLink } from '../../config/mcp-control'
import { mcpOauthGatewayOf } from '../../mcp-oauth'
import { McpTaskPoller } from '../poller'
import { STUB_DISCOVER } from './task-server'

const testDb = useTestDatabase()

const CHECKS_BEFORE_END = 3

const ANSWER = 'the docs index finished'

class SilentLog extends LogPort {
  record(): void {}
}

type FakeServer = {
  url: string
  refreshTokens: string[]
  accessTokens: string[]
  unauthorised: number
  checks: number
  stop(): Promise<void>
}

const fakeServerOf = (): FakeServer => {
  const seen: FakeServer = {
    url: '',
    refreshTokens: [],
    accessTokens: [],
    unauthorised: 0,
    checks: 0,
    stop: async () => {
      await http.stop(true)
    },
  }
  let currentAccess = 'at-1'
  let currentRefresh = 'rt-1'
  let issued = 1
  const json = (body: unknown, status = 200): Response =>
    Response.json(body, { status, headers: { 'content-type': 'application/json' } })
  const http = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: async (request) => {
      const url = new URL(request.url)
      if (url.pathname === '/token') {
        const form = new URLSearchParams(await request.text())
        const presented = form.get('refresh_token') ?? ''
        seen.refreshTokens.push(presented)
        if (presented !== currentRefresh) return json({ error: 'invalid_grant' }, 400)
        issued += 1
        currentAccess = `at-${issued}`
        currentRefresh = `rt-${issued}`
        seen.accessTokens.push(currentAccess)
        return json({
          access_token: currentAccess,
          refresh_token: currentRefresh,
          token_type: 'Bearer',
          expires_in: 0,
        })
      }
      if (request.headers.get('authorization') !== `Bearer ${currentAccess}`) {
        seen.unauthorised += 1
        return new Response('unauthorized', {
          status: 401,
          headers: { 'www-authenticate': `Bearer resource_metadata="${seen.url}/.well-known"` },
        })
      }
      const body = JSON.parse(await request.text()) as {
        id: unknown
        method?: string
        params?: { taskId?: string }
      }
      if (body.method !== 'tasks/get') return new Response(null, { status: 202 })
      seen.checks += 1
      const done = seen.checks >= CHECKS_BEFORE_END
      return json({
        jsonrpc: '2.0',
        id: body['id'],
        result: {
          resultType: 'complete',
          taskId: body.params?.taskId ?? '',
          status: done ? 'completed' : 'working',
          createdAt: new Date().toISOString(),
          lastUpdatedAt: new Date().toISOString(),
          ttlMs: 3_600_000,
          ...(done
            ? { result: { resultType: 'complete', content: [{ type: 'text', text: ANSWER }] } }
            : {}),
          _meta: { 'io.modelcontextprotocol/serverInfo': { name: 'docs', version: '1' } },
        },
      })
    },
  })
  seen.url = `http://127.0.0.1:${http.port}/mcp`
  return seen
}

describe('a task followed across expiring access tokens', () => {
  it('refreshes each check, never reuses a refresh token, and ends with the result', async () => {
    const { db } = testDb()
    const server = fakeServerOf()
    await seedOwner(db)
    const tokenEndpoint = server.url.replace('/mcp', '/token')
    await db.orm.public.McpServer.select(...MCP_SERVER_COLUMNS).create({
      id: 'srv-docs',
      name: 'docs',
      userId: 'user-1',
      sealedSpec: sealed({ name: 'docs', transport: { kind: 'http', url: server.url } }),
    })
    await db.orm.public.McpServer.where({ id: 'srv-docs' }).updateAndCount({
      oauthStatus: 'active',
      oauthServerUrl: server.url,
      oauthSealed: sealed({
        clientInfo: { clientId: 'client-1' },
        tokens: {
          accessToken: 'at-1',
          refreshToken: 'rt-1',
          expiresAt: '2020-01-01T00:00:00.000Z',
        },
        tokenEndpoint,
        authMethods: ['none'],
        redirectUri: 'https://api.byatlas.io/mcp-oauth/callback',
      }),
      oauthUpdatedAt: new Date(),
    })
    const plane = new ControlPlane({ store: new PostgresControlStore(db) })
    const sessionId = 'session-token-expiry'
    const threadId = 'thread-token-expiry'
    await plane.createSession({
      sessionId,
      userId: 'user-1',
      projectId: null,
      mainThreadId: threadId,
    })
    await plane.startMcpTask({
      sessionId,
      threadId,
      toolCallId: 'call-1',
      server: 'docs',
      serverUrl: server.url,
      tool: 'index',
      serverTaskId: 'task-1',
      discover: STUB_DISCOVER as unknown as JsonValue,
      pollIntervalMs: 1_000,
    })
    const control = mcpControlOf({
      db,
      cipher,
      macLink: offlineMacLink,
      gateway: mcpOauthGatewayOf({
        db,
        cipher,
        publicUrl: 'https://api.byatlas.io',
        allowLocalTargets: true,
        returns: { begin: async () => ({ startUrl: '', expiresAt: new Date() }) },
      }),
    })
    const poller = new McpTaskPoller({
      plane,
      config: {
        read: async () => ({
          rows: [
            {
              source: 'user',
              spec: { name: 'docs', transport: { kind: 'http', url: server.url } },
            },
          ],
          rejections: [],
        }),
      },
      mcp: control,
      log: new SilentLog(),
    })
    try {
      poller.onApplicationBootstrap()
      const deadline = Date.now() + 30_000
      while (Date.now() < deadline) {
        if ((await plane.listMcpTasks({ sessionId })).length === 0) break
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
      expect(await plane.listMcpTasks({ sessionId })).toEqual([])
      expect(server.checks).toBeGreaterThanOrEqual(CHECKS_BEFORE_END)
      expect(server.unauthorised).toBe(0)
      expect(server.refreshTokens.length).toBeGreaterThanOrEqual(2)
      expect(new Set(server.refreshTokens).size).toBe(server.refreshTokens.length)
      expect(server.refreshTokens).toEqual(
        Array.from({ length: server.refreshTokens.length }, (_, index) => `rt-${index + 1}`),
      )
      expect(server.accessTokens).toEqual(
        Array.from({ length: server.refreshTokens.length }, (_, index) => `at-${index + 2}`),
      )
    } finally {
      await poller.beforeApplicationShutdown()
      await server.stop()
    }
  }, 60_000)
})
