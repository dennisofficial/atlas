import { describe, expect, it, beforeEach } from 'bun:test'
import { db } from '@dltech/atlas-db'
import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'
import { EArtifactAiError, type ArtifactAiCredential } from '@dltech/atlas-artifacts'
import { EAuthKind, EAuthProvider } from '@dltech/atlas-core'

import {
  NOW,
  OWNER,
  grantFetch,
  seedAccount,
  seedActive,
  seedArtifact,
  seedConnection,
  serviceOf,
} from './artifact-credential.fixture'

useTestDatabase()

beforeEach(async () => {
  await seedUser({ db, id: OWNER })
})

const apiKeyOf = (accountId: string, apiKey: string): ArtifactAiCredential => ({
  provider: EAuthProvider.Anthropic,
  kind: EAuthKind.ApiKey,
  accountId,
  apiKey,
})

const oauthOf = (accountId: string): ArtifactAiCredential => ({
  provider: EAuthProvider.Anthropic,
  kind: EAuthKind.Oauth,
  accountId,
  accessToken: 'at-stored',
  expiresAt: new Date(NOW + 3_600_000).toISOString(),
})

const activeOf = async (provider: string) =>
  (await db.orm.public.ActiveAccount.first({ userId: OWNER, provider }))?.accountId

describe('artifact ai credential rotation', () => {
  it('rotates the active account and returns its credential', async () => {
    await seedArtifact({ credentials: ['anthropic:api-key'] })
    await seedAccount({ id: 'acc-a', provider: 'anthropic', kind: 'api-key', apiKey: 'key-a' })
    await seedAccount({ id: 'acc-b', provider: 'anthropic', kind: 'api-key', apiKey: 'key-b' })
    await seedActive({ provider: 'anthropic', accountId: 'acc-a' })

    const credential = await serviceOf(grantFetch().fetchFn).handle({
      action: 'rotate',
      subdomain: 'sub1',
      credential: apiKeyOf('acc-a', 'key-a'),
    })

    expect(credential).toMatchObject({ kind: 'api-key', accountId: 'acc-b', apiKey: 'key-b' })
    expect(await activeOf('anthropic')).toBe('acc-b')
  })

  it('reports an exhausted rotation when no sibling account is left', async () => {
    await seedArtifact({ credentials: ['anthropic:api-key'] })
    await seedAccount({ id: 'acc-a', provider: 'anthropic', kind: 'api-key', apiKey: 'key-a' })
    await seedActive({ provider: 'anthropic', accountId: 'acc-a' })

    await expect(
      serviceOf(grantFetch().fetchFn).handle({
        action: 'rotate',
        subdomain: 'sub1',
        credential: apiKeyOf('acc-a', 'key-a'),
      }),
    ).rejects.toMatchObject({ code: EArtifactAiError.RotationExhausted })
  })

  it('moves between accounts of the requested kind without touching another kind active pointer', async () => {
    await seedArtifact({ credentials: ['anthropic:oauth'] })
    await seedAccount({ id: 'key-acc', provider: 'anthropic', kind: 'api-key', apiKey: 'key' })
    await seedAccount({
      id: 'oauth-a',
      provider: 'anthropic',
      kind: 'oauth',
      connectionId: 'conn-a',
      createdAt: new Date(NOW - 2_000),
    })
    await seedAccount({
      id: 'oauth-b',
      provider: 'anthropic',
      kind: 'oauth',
      connectionId: 'conn-b',
      createdAt: new Date(NOW - 1_000),
    })
    await seedActive({ provider: 'anthropic', accountId: 'key-acc' })
    await seedConnection({ id: 'conn-a' })
    await seedConnection({ id: 'conn-b' })
    const service = serviceOf(grantFetch().fetchFn)

    const next = await service.handle({
      action: 'rotate',
      subdomain: 'sub1',
      credential: oauthOf('oauth-a'),
    })

    expect(next).toMatchObject({ kind: 'oauth', accountId: 'oauth-b' })
    expect(await activeOf('anthropic')).toBe('key-acc')
    await expect(
      service.handle({
        action: 'rotate',
        subdomain: 'sub1',
        credential: oauthOf('oauth-b'),
        tried: ['oauth-a'],
      }),
    ).rejects.toMatchObject({ code: EArtifactAiError.RotationExhausted })
  })
})
