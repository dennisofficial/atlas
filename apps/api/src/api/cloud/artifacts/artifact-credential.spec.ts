import { describe, expect, it, beforeEach } from 'bun:test'
import { db } from '@dltech/atlas-db'
import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'
import { BadRequestException, UnauthorizedException } from '@nestjs/common'
import { EArtifactAiError } from '@dltech/atlas-artifacts'
import { EAuthKind, EAuthProvider } from '@dltech/atlas-core'

import { EnvService } from '../../../_core/config/env/env.service'
import { ArtifactAiCredentialError, ArtifactCredentialResolver, SecretCipher } from '../../../agent'
import { ModelTokenService } from '../../../agent/tokens/model-token-service'
import { OauthConnectionStore } from '../../../agent/tokens/oauth-connection-store'
import { ArtifactCredentialService } from './artifact-credential.service'
import { ArtifactCredentialController } from './artifact-credential.controller'

useTestDatabase()

const KEY = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2'
const cipher = new SecretCipher(KEY)
const OWNER = 'session-a'
const HOST_SECRET = 'host-secret'
const NOW = Date.parse('2026-12-21T12:00:00.000Z')

const sealed = (value: unknown): string => cipher.encrypt(JSON.stringify(value))

const seedAccount = async (args: {
  id: string
  provider: string
  kind: 'api-key' | 'oauth'
  status?: string
  connectionId?: string
  apiKey?: string
}): Promise<void> => {
  const secret =
    args.kind === 'api-key'
      ? { kind: 'api-key', apiKey: args.apiKey ?? 'sk-test' }
      : {
          kind: 'oauth',
          tokens: {
            accessToken: 'unused',
            refreshToken: 'unused',
            expiresAt: '2030-01-01T00:00:00.000Z',
          },
          authority: { url: 'https://example.test', connectionId: args.connectionId ?? 'conn-1' },
        }
  await db.orm.public.AgentAccount.create({
    id: args.id,
    userId: OWNER,
    provider: args.provider,
    kind: args.kind,
    origin: 'login',
    label: args.id,
    status: args.status ?? 'active',
    sealedSecret: sealed(secret),
  })
}

const seedActive = async (args: { provider: string; accountId: string }): Promise<void> => {
  await db.orm.public.ActiveAccount.upsert({
    create: { userId: OWNER, provider: args.provider, accountId: args.accountId },
    update: { accountId: args.accountId },
    conflictOn: { userId: OWNER, provider: args.provider },
  })
}

const seedConnection = async (args: {
  id?: string
  provider?: string
  accessToken?: string
  refreshToken?: string
  expiresAt?: string
}): Promise<void> => {
  await db.orm.public.OauthConnection.create({
    id: args.id ?? 'conn-1',
    provider: args.provider ?? 'anthropic',
    userId: OWNER,
    authorizationId: args.id ?? 'conn-1',
    sealedTokens: cipher.encrypt(
      JSON.stringify({
        accessToken: args.accessToken ?? 'at-stored',
        refreshToken: args.refreshToken ?? 'rt-stored',
        issuedAt: new Date(NOW - 3_000_000).toISOString(),
        expiresAt: args.expiresAt ?? new Date(NOW + 3_600_000).toISOString(),
        accountId: 'provider-account-1',
      }),
    ),
  })
}

const seedArtifact = async (args: {
  subdomain?: string
  credentials: string[]
  currentVersion?: number
}): Promise<void> => {
  const currentVersion = args.currentVersion ?? 1
  await db.orm.public.Artifact.create({
    id: 'art-1',
    userId: OWNER,
    subdomain: args.subdomain ?? 'sub1',
    name: 'demo',
    currentVersion,
  })
  if (currentVersion === 0) return
  await db.orm.public.ArtifactVersion.create({
    id: 'ver-1',
    artifactId: 'art-1',
    version: currentVersion,
    status: 'ready',
    manifest: [],
    spec: {
      runtime: 'worker',
      worker: { main: '_worker/index.js' },
      ai: { credentials: args.credentials },
    },
    sourceHash: 'src',
    specHash: 'spec',
    bytes: 0,
    fileCount: 0,
  })
}

const grantFetch = () => {
  const bodies: unknown[] = []
  const fetchFn = async (_url: string, init?: RequestInit): Promise<Response> => {
    bodies.push(JSON.parse(String(init?.body)))
    return new Response(
      JSON.stringify({ access_token: 'at-new', refresh_token: 'rt-new', expires_in: 3600 }),
      { status: 200 },
    )
  }
  return { bodies, fetchFn }
}

const resolverOf = (fetchFn: ReturnType<typeof grantFetch>['fetchFn']) =>
  new ArtifactCredentialResolver({
    db,
    cipher,
    tokens: new ModelTokenService({
      store: new OauthConnectionStore(db),
      cipher,
      now: () => NOW,
      fetchFn,
    }),
  })

const serviceOf = (fetchFn: ReturnType<typeof grantFetch>['fetchFn']) =>
  new ArtifactCredentialService(resolverOf(fetchFn))

const controllerOf = (service: ArtifactCredentialService) =>
  new ArtifactCredentialController(new EnvService({ ARTIFACTS_HOST_SECRET: HOST_SECRET }), service)

beforeEach(async () => {
  await seedUser({ db, id: OWNER })
})

describe('artifact ai credentials', () => {
  it('refuses a name the live version did not declare', async () => {
    await seedArtifact({ credentials: ['anthropic:api-key'] })
    const service = serviceOf(grantFetch().fetchFn)

    await expect(
      service.handle({ action: 'read', subdomain: 'sub1', name: 'openai:oauth' }),
    ).rejects.toBeInstanceOf(ArtifactAiCredentialError)
  })

  it('reads an api-key credential for the declared provider', async () => {
    await seedArtifact({ credentials: ['gateway'] })
    await seedAccount({ id: 'gw', provider: 'gateway', kind: 'api-key', apiKey: 'gw-key' })
    await seedActive({ provider: 'gateway', accountId: 'gw' })

    const credential = await serviceOf(grantFetch().fetchFn).handle({
      action: 'read',
      subdomain: 'sub1',
      name: 'gateway',
    })

    expect(credential).toEqual({
      provider: EAuthProvider.Gateway,
      kind: EAuthKind.ApiKey,
      accountId: 'gw',
      apiKey: 'gw-key',
    })
  })

  it('reads an oauth credential through the model token service', async () => {
    await seedArtifact({ credentials: ['anthropic:oauth'] })
    await seedAccount({ id: 'claude', provider: 'anthropic', kind: 'oauth' })
    await seedActive({ provider: 'anthropic', accountId: 'claude' })
    await seedConnection({})
    const http = grantFetch()

    const credential = await serviceOf(http.fetchFn).handle({
      action: 'read',
      subdomain: 'sub1',
      name: 'anthropic:oauth',
    })

    expect(credential).toMatchObject({
      provider: 'anthropic',
      kind: 'oauth',
      accountId: 'claude',
      accessToken: 'at-stored',
      providerAccountId: 'provider-account-1',
    })
    expect(http.bodies).toEqual([])
  })

  it('forces a refresh when the rejected token is the stored one', async () => {
    await seedArtifact({ credentials: ['anthropic:oauth'] })
    await seedAccount({ id: 'claude', provider: 'anthropic', kind: 'oauth' })
    await seedActive({ provider: 'anthropic', accountId: 'claude' })
    await seedConnection({ accessToken: 'at-stored' })
    const http = grantFetch()

    const credential = await serviceOf(http.fetchFn).handle({
      action: 'refresh',
      subdomain: 'sub1',
      credential: {
        provider: EAuthProvider.Anthropic,
        kind: EAuthKind.Oauth,
        accountId: 'claude',
        accessToken: 'at-stored',
        expiresAt: new Date(NOW + 3_600_000).toISOString(),
      },
    })

    expect(credential).toMatchObject({ kind: 'oauth', accessToken: 'at-new' })
    expect(http.bodies).toEqual([
      { grant_type: 'refresh_token', client_id: expect.any(String), refresh_token: 'rt-stored' },
    ])
  })

  it('rotates the active account and returns its credential', async () => {
    await seedArtifact({ credentials: ['anthropic:api-key'] })
    await seedAccount({ id: 'acc-a', provider: 'anthropic', kind: 'api-key', apiKey: 'key-a' })
    await seedAccount({ id: 'acc-b', provider: 'anthropic', kind: 'api-key', apiKey: 'key-b' })
    await seedActive({ provider: 'anthropic', accountId: 'acc-a' })

    const credential = await serviceOf(grantFetch().fetchFn).handle({
      action: 'rotate',
      subdomain: 'sub1',
      credential: {
        provider: EAuthProvider.Anthropic,
        kind: EAuthKind.ApiKey,
        accountId: 'acc-a',
        apiKey: 'key-a',
      },
    })

    expect(credential).toMatchObject({ kind: 'api-key', accountId: 'acc-b', apiKey: 'key-b' })
    const pointer = await db.orm.public.ActiveAccount.first({
      userId: OWNER,
      provider: 'anthropic',
    })
    expect(pointer?.accountId).toBe('acc-b')
  })

  it('reports an exhausted rotation when no sibling account is left', async () => {
    await seedArtifact({ credentials: ['anthropic:api-key'] })
    await seedAccount({ id: 'acc-a', provider: 'anthropic', kind: 'api-key', apiKey: 'key-a' })
    await seedActive({ provider: 'anthropic', accountId: 'acc-a' })

    await expect(
      serviceOf(grantFetch().fetchFn).handle({
        action: 'rotate',
        subdomain: 'sub1',
        credential: {
          provider: EAuthProvider.Anthropic,
          kind: EAuthKind.ApiKey,
          accountId: 'acc-a',
          apiKey: 'key-a',
        },
      }),
    ).rejects.toMatchObject({ code: EArtifactAiError.RotationExhausted })
  })

  it('selects an account of the requested kind over the active account of another kind', async () => {
    await seedArtifact({ credentials: ['anthropic', 'anthropic:oauth'] })
    await seedAccount({ id: 'key-acc', provider: 'anthropic', kind: 'api-key', apiKey: 'key' })
    await seedAccount({ id: 'oauth-acc', provider: 'anthropic', kind: 'oauth' })
    await seedActive({ provider: 'anthropic', accountId: 'key-acc' })
    await seedConnection({})

    const service = serviceOf(grantFetch().fetchFn)
    const keyed = await service.handle({ action: 'read', subdomain: 'sub1', name: 'anthropic' })
    const oauth = await service.handle({
      action: 'read',
      subdomain: 'sub1',
      name: 'anthropic:oauth',
    })

    expect(keyed).toMatchObject({ kind: 'api-key', accountId: 'key-acc' })
    expect(oauth).toMatchObject({ kind: 'oauth', accountId: 'oauth-acc' })
  })

  it('answers artifact-not-found for an unknown subdomain', async () => {
    await expect(
      serviceOf(grantFetch().fetchFn).handle({
        action: 'read',
        subdomain: 'missing',
        name: 'gateway',
      }),
    ).rejects.toMatchObject({ code: EArtifactAiError.ArtifactNotFound })
  })
})

describe('artifact credential controller', () => {
  it('refuses a request with the wrong shared secret', async () => {
    const controller = controllerOf(serviceOf(grantFetch().fetchFn))

    await expect(
      controller.handleCredential(
        { action: 'read', subdomain: 'sub1', name: 'gateway' },
        'wrong-secret',
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException)
  })

  it('maps a not-declared credential to a bad request carrying its code', async () => {
    await seedArtifact({ credentials: [] })
    const controller = controllerOf(serviceOf(grantFetch().fetchFn))

    const failure = controller.handleCredential(
      { action: 'read', subdomain: 'sub1', name: 'gateway' },
      HOST_SECRET,
    )

    await expect(failure).rejects.toBeInstanceOf(BadRequestException)
    await expect(failure).rejects.toMatchObject({
      response: { code: EArtifactAiError.NotDeclared },
    })
  })
})
