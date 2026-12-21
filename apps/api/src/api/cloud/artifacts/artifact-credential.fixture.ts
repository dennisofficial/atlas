import { db } from '@dltech/atlas-db'

import { EnvService } from '../../../_core/config/env/env.service'
import { ArtifactCredentialResolver, SecretCipher } from '../../../agent'
import { ModelTokenService } from '../../../agent/tokens/model-token-service'
import { OauthConnectionStore } from '../../../agent/tokens/oauth-connection-store'
import { ArtifactCredentialService } from './artifact-credential.service'
import { ArtifactCredentialController } from './artifact-credential.controller'

const KEY = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2'
const cipher = new SecretCipher(KEY)
export const fixtureCipher = cipher
export const OWNER = 'session-a'
export const HOST_SECRET = 'host-secret'
export const NOW = Date.parse('2026-12-21T12:00:00.000Z')

const sealed = (value: unknown): string => cipher.encrypt(JSON.stringify(value))

export const seedAccount = async (args: {
  id: string
  provider: string
  kind: 'api-key' | 'oauth'
  status?: string
  connectionId?: string
  apiKey?: string
  createdAt?: Date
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
    ...(args.createdAt === undefined ? {} : { createdAt: args.createdAt }),
  })
}

export const seedActive = async (args: { provider: string; accountId: string }): Promise<void> => {
  await db.orm.public.ActiveAccount.upsert({
    create: { userId: OWNER, provider: args.provider, accountId: args.accountId },
    update: { accountId: args.accountId },
    conflictOn: { userId: OWNER, provider: args.provider },
  })
}

export const seedConnection = async (args: {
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

export const seedArtifact = async (args: {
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

export const grantFetch = () => {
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

export const serviceOf = (fetchFn: ReturnType<typeof grantFetch>['fetchFn']) =>
  new ArtifactCredentialService(resolverOf(fetchFn))

export const controllerOf = (service: ArtifactCredentialService) =>
  new ArtifactCredentialController(new EnvService({ ARTIFACTS_HOST_SECRET: HOST_SECRET }), service)
