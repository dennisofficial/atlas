import { EReturnSurface } from '@dltech/atlas-core'
import type { NestExpressApplication } from '@nestjs/platform-express'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { EnvService } from '../../../_core/config/env/env.service'
import { SESSION_VERIFIER } from '../../../_core/ports/session-verifier'
import { SecretCipherService } from '../../../_lib/crypto/secret-cipher.service'
import { InProcessRefreshLock, RefreshLock } from '../../../_lib/refresh-lock/refresh-lock'
import { SessionMiddleware } from '../../../_module/session/session.middleware'
import {
  MCP_OAUTH_BEGIN,
  type McpOauthSessionBeginAnswer,
  type McpOauthSessionBeginRequest,
} from '../../../agent'
import {
  createOauthApp,
  mutate,
  SESSIONS,
  sessionVerifier,
} from '../../platform/oauth-connections/oauth-connections.router.fixture'
import { FakeMcpClock, FakeMcpFetcher, FakeMcpStore, TEST_CONFIG } from './mcp-oauth.fakes'
import { McpOauthAccessService } from './mcp-oauth-access.service'
import { McpOauthRouter } from './mcp-oauth.router'
import { McpOauthService } from './mcp-oauth.service'
import { McpOauthClock, McpOauthConfig, McpOauthFetcher, McpOauthStore } from './mcp-oauth.types'

const HEX_KEY = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2'
const START_LINK = 'https://api.byatlas.io/return/start/fresh?surface=tui&port=53682'

describe('mcpOauth.beginForSession', () => {
  let app: NestExpressApplication
  let requests: McpOauthSessionBeginRequest[]
  let answer: McpOauthSessionBeginAnswer

  beforeEach(async () => {
    requests = []
    answer = { kind: 'redirect', url: START_LINK }
    const fetcher = new FakeMcpFetcher()
    app = await createOauthApp([
      McpOauthRouter,
      McpOauthService,
      McpOauthAccessService,
      SessionMiddleware,
      { provide: McpOauthStore, useValue: new FakeMcpStore() },
      { provide: McpOauthClock, useValue: new FakeMcpClock(Date.now()) },
      { provide: McpOauthFetcher, useValue: fetcher },
      { provide: McpOauthConfig, useValue: TEST_CONFIG },
      { provide: RefreshLock, useValue: new InProcessRefreshLock() },
      {
        provide: SecretCipherService,
        useValue: new SecretCipherService(new EnvService({ SECRETS_ENCRYPTION_KEY: HEX_KEY })),
      },
      { provide: SESSION_VERIFIER, useValue: sessionVerifier(SESSIONS) },
      {
        provide: MCP_OAUTH_BEGIN,
        useValue: {
          beginForSession: async (request: McpOauthSessionBeginRequest) => {
            requests.push(request)
            return answer
          },
        },
      },
    ])
  })

  afterEach(() => app.close())

  const body = { sessionId: 'ses_1', server: 'posthog', surface: 'tui', port: 53682 }

  it('answers a fresh start link for the signed-in user', async () => {
    const res = await mutate({
      app,
      procedure: 'mcpOauth.beginForSession',
      token: 'session-a',
      body,
    })

    expect(res.status).toBe(200)
    expect(res.body.result.data).toEqual({ outcome: 'redirect', authorizationUrl: START_LINK })
    expect(requests).toEqual([
      {
        userId: 'user-a',
        sessionId: 'ses_1',
        server: 'posthog',
        surface: EReturnSurface.Tui,
        port: 53682,
      },
    ])
  })

  it('defaults the surface to the web', async () => {
    await mutate({
      app,
      procedure: 'mcpOauth.beginForSession',
      token: 'session-a',
      body: { sessionId: 'ses_1', server: 'posthog' },
    })

    expect(requests[0]?.surface).toBe(EReturnSurface.Web)
  })

  it('answers connected for a server that already holds a grant', async () => {
    answer = { kind: 'connected' }

    const res = await mutate({
      app,
      procedure: 'mcpOauth.beginForSession',
      token: 'session-a',
      body,
    })

    expect(res.body.result.data).toEqual({ outcome: 'connected' })
  })

  it('answers unsupported with the reason', async () => {
    answer = { kind: 'unsupported', reason: 'this session is not yours' }

    const res = await mutate({
      app,
      procedure: 'mcpOauth.beginForSession',
      token: 'session-b',
      body,
    })

    expect(res.body.result.data).toEqual({
      outcome: 'unsupported',
      reason: 'this session is not yours',
    })
  })

  it('refuses a caller without a user session', async () => {
    expect((await mutate({ app, procedure: 'mcpOauth.beginForSession', body })).status).toBe(401)
    expect(
      (
        await mutate({
          app,
          procedure: 'mcpOauth.beginForSession',
          token: 'sandbox-token-1',
          body,
        })
      ).status,
    ).toBe(401)
    expect(requests).toEqual([])
  })

  it('rejects a port outside the unprivileged range', async () => {
    const res = await mutate({
      app,
      procedure: 'mcpOauth.beginForSession',
      token: 'session-a',
      body: { ...body, port: 80 },
    })

    expect(res.status).toBe(400)
  })
})
