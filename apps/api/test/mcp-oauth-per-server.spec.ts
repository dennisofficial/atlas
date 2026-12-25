import { randomUUID } from 'node:crypto'
import { db } from '@dltech/atlas-db'
import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'
import { seedProject } from '../src/test/web-settings.fake-db'
import { EMcpOauthGrantStatus, EMcpServerScope } from '@dltech/atlas-wire'
import { describe, expect, it } from 'bun:test'
import { SecretCipher } from '@dltech/atlas-pods/config/secret-cipher'
import { EnvService } from '../src/_core/config/env/env.service'
import { SecretCipherService } from '../src/_lib/crypto/secret-cipher.service'
import { McpOauthService } from '../src/api/cloud/mcp-oauth/mcp-oauth.service'
import { sealJson, type SealedGrant } from '../src/agent'
import { mcpOauthGatewayOf } from '../src/agent/mcp-oauth/gateway'
import { EGrantRowStatus } from '../src/api/cloud/mcp-oauth/mcp-oauth.types'
import { PrismaMcpOauthStore } from '../src/api/cloud/mcp-oauth/prisma-mcp-oauth.store'
import { mcpServersServiceOf } from '../src/api/cloud/mcp-servers/mcp-servers.service.fixture'
import { EMcpTransportKind } from '../src/api/cloud/mcp-servers/mcp-servers.types'
import { MCP_SERVER_COLUMNS } from '../src/_lib/mcp-server-columns'

const HEX_KEY = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2'
const SERVER_URL = 'https://mcp.example.com/mcp'
const GRANT_REDIRECT_URI = 'https://api.byatlas.io/mcp-oauth/callback'

describe('per-server mcp oauth over real PostgreSQL', () => {
  const runId = randomUUID()
  const ownerId = `owner-${runId}`
  const projectA = `proj-a-${runId}`
  const projectB = `proj-b-${runId}`
  const cipher = new SecretCipherService(new EnvService({ SECRETS_ENCRYPTION_KEY: HEX_KEY }))
  const database = useTestDatabase()
  const services = () => {
    const store = new PrismaMcpOauthStore()
    return {
      store,
      oauth: new McpOauthService(store, cipher),
      servers: mcpServersServiceOf(cipher),
    }
  }
  const gateway = () =>
    mcpOauthGatewayOf({
      db: database().db,
      cipher: new SecretCipher(HEX_KEY),
      publicUrl: 'https://api.test',
      allowLocalTargets: true,
      returns: { begin: async () => ({ startUrl: '', expiresAt: new Date() }) },
    })
  const sealedTokens = (accessToken: string) =>
    sealJson({
      cipher,
      value: {
        clientInfo: { clientId: 'c' },
        tokens: { accessToken, expiresAt: new Date(Date.now() + 3_600_000).toISOString() },
        tokenEndpoint: 'https://auth.example.com/token',
        redirectUri: GRANT_REDIRECT_URI,
      } satisfies SealedGrant,
    })
  it('two project rows with the same url hold independent grants', async () => {
    await seedUser({ db: database().db, id: ownerId })
    await seedProject({ id: projectA, ownerUserId: ownerId })
    await seedProject({ id: projectB, ownerUserId: ownerId })
    const { store, oauth } = services()

    const putSpec = {
      transport: { kind: EMcpTransportKind.Http, url: SERVER_URL },
    }
    await db.orm.public.McpServer.select(...MCP_SERVER_COLUMNS).create({
      id: `srv-a-${runId}`,
      projectId: projectA,
      name: 'posthog',
      sealedSpec: cipher.encrypt(JSON.stringify({ name: 'posthog', ...putSpec })),
    })
    await db.orm.public.McpServer.select(...MCP_SERVER_COLUMNS).create({
      id: `srv-b-${runId}`,
      projectId: projectB,
      name: 'posthog',
      sealedSpec: cipher.encrypt(JSON.stringify({ name: 'posthog', ...putSpec })),
    })
    await store.writeGrant({
      id: `srv-a-${runId}`,
      serverUrl: new URL(SERVER_URL).toString(),
      sealed: sealedTokens('token-a'),
    })

    const listedA = await oauth.servers({ userId: ownerId, projectId: projectA })
    const listedB = await oauth.servers({ userId: ownerId, projectId: projectB })
    expect(listedA[0]?.status).toBe(EMcpOauthGrantStatus.Connected)
    expect(listedB[0]?.status).toBe(EMcpOauthGrantStatus.None)

    const granted = await gateway().refresh({
      userId: ownerId,
      projectId: projectA,
      name: 'posthog',
      url: SERVER_URL,
    })
    expect(granted).toMatchObject({ ok: true, accessToken: 'token-a' })
    const outsideProject = await gateway().refresh({
      userId: ownerId,
      projectId: projectB,
      name: 'posthog',
      url: SERVER_URL,
    })
    expect(outsideProject).toMatchObject({ ok: false, signIn: true })
  })

  it('fences claim, complete, release and reject on the generation and attempt', async () => {
    await seedUser({ db: database().db, id: ownerId })
    const { store } = services()
    await db.orm.public.McpServer.select(...MCP_SERVER_COLUMNS).create({
      id: `srv-fence-${runId}`,
      userId: ownerId,
      name: 'fence',
      sealedSpec: cipher.encrypt(
        JSON.stringify({ name: 'fence', transport: { kind: 'http', url: SERVER_URL } }),
      ),
      oauthServerUrl: new URL(SERVER_URL).toString(),
      oauthSealed: sealedTokens('token-0'),
      oauthStatus: 'active',
      oauthUpdatedAt: new Date(),
    })
    const id = `srv-fence-${runId}`
    const claimArgs = {
      id,
      generation: 0,
      attemptId: 'attempt-1',
      startedAt: new Date(),
    }
    expect(await store.claim(claimArgs)).toBe(true)
    expect(await store.claim({ ...claimArgs, attemptId: 'attempt-0' })).toBe(true)
    expect(await store.complete({ id, attemptId: 'attempt-1', generation: 0, sealed: 'x' })).toBe(
      false,
    )
    expect(await store.claim(claimArgs)).toBe(true)
    expect(await store.claim({ ...claimArgs, generation: 9 })).toBe(false)

    expect(
      await store.complete({ id, attemptId: 'other', generation: 0, sealed: 'sealed-1' }),
    ).toBe(false)
    expect(
      await store.complete({ id, attemptId: 'attempt-1', generation: 0, sealed: 'sealed-1' }),
    ).toBe(true)
    const completed = await db.orm.public.McpServer.select(...MCP_SERVER_COLUMNS).first({ id })
    expect(completed).toMatchObject({
      oauthSealed: 'sealed-1',
      oauthGeneration: 1,
      oauthRefreshAttempt: null,
    })

    await db.orm.public.McpServer.where({ id }).updateAndCount({
      oauthRefreshAttempt: 'attempt-2',
      oauthRefreshStartedAt: new Date(),
    })
    expect(await store.release({ id, attemptId: 'attempt-2', generation: 1 })).toBe(true)
    expect(await store.release({ id, attemptId: 'attempt-2', generation: 1 })).toBe(false)

    await db.orm.public.McpServer.where({ id }).updateAndCount({
      oauthRefreshAttempt: 'attempt-3',
      oauthRefreshStartedAt: new Date(),
    })
    expect(await store.reject({ id, attemptId: 'attempt-3', generation: 1 })).toBe(true)
    const rejected = await db.orm.public.McpServer.select(...MCP_SERVER_COLUMNS).first({ id })
    expect(rejected).toMatchObject({ oauthStatus: 'expired', oauthRefreshAttempt: null })
    expect(await store.claim({ ...claimArgs, generation: 1, attemptId: 'attempt-4' })).toBe(false)
  })

  it('a cloud put that changes the url clears the grant, same url keeps it', async () => {
    await seedUser({ db: database().db, id: ownerId })
    const { store, servers } = services()
    await servers.put({
      scope: EMcpServerScope.Personal,
      userId: ownerId,
      name: 'posthog',
      spec: { transport: { kind: EMcpTransportKind.Http, url: SERVER_URL } },
    })
    const row = await store.findByName({ userId: ownerId, name: 'posthog' })
    if (row === null) throw new Error('no server')
    await store.writeGrant({
      id: row.id,
      serverUrl: new URL(SERVER_URL).toString(),
      sealed: sealedTokens('token-1'),
    })

    await servers.put({
      scope: EMcpServerScope.Personal,
      userId: ownerId,
      name: 'posthog',
      spec: {
        transport: {
          kind: EMcpTransportKind.Http,
          url: SERVER_URL,
          headers: { 'x-team': 'atlas' },
        },
      },
    })
    const kept = await store.findServer({ id: row.id })
    expect(kept?.oauthStatus).toBe(EGrantRowStatus.Active)
    expect(kept?.oauthSealed).not.toBeNull()

    await servers.put({
      scope: EMcpServerScope.Personal,
      userId: ownerId,
      name: 'posthog',
      spec: { transport: { kind: EMcpTransportKind.Http, url: 'https://other.example.com/mcp' } },
    })
    const cleared = await store.findServer({ id: row.id })
    expect(cleared?.oauthServerUrl).toBeNull()
    expect(cleared?.oauthSealed).toBeNull()
    expect(cleared?.oauthStatus).toBeNull()
    expect(cleared?.oauthGeneration).toBe(2)
  })

  it('a move to the personal layer keeps the grant usable from every project', async () => {
    await seedUser({ db: database().db, id: ownerId })
    await seedProject({ id: projectA, ownerUserId: ownerId })
    await seedProject({ id: projectB, ownerUserId: ownerId })
    const { store, servers } = services()
    const from = { scope: EMcpServerScope.Project, projectId: projectA }
    await servers.put({
      ...from,
      userId: ownerId,
      name: 'posthog',
      spec: { transport: { kind: EMcpTransportKind.Http, url: SERVER_URL } },
    })
    const row = await store.findByName({ projectId: projectA, name: 'posthog' })
    if (row === null) throw new Error('no server')
    await store.writeGrant({
      id: row.id,
      serverUrl: new URL(SERVER_URL).toString(),
      sealed: sealedTokens('token-moved'),
    })

    await servers.move({
      userId: ownerId,
      from,
      to: { scope: EMcpServerScope.Personal },
      name: 'posthog',
    })

    for (const projectId of [projectA, projectB]) {
      expect(
        await gateway().refresh({ userId: ownerId, projectId, name: 'posthog', url: SERVER_URL }),
      ).toMatchObject({ ok: true, accessToken: 'token-moved' })
    }
  })
})
