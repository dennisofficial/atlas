import { describe, expect, it, beforeEach } from 'bun:test'
import { db } from '@dltech/atlas-db'
import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'
import { BadRequestException, UnauthorizedException } from '@nestjs/common'
import { EArtifactAiError } from '@dltech/atlas-artifacts'
import { EAuthKind, EAuthProvider } from '@dltech/atlas-core'

import { ArtifactAiCredentialError, ArtifactCredentialResolver } from '../../../agent'
import { CredentialError, ECredentialFailure } from '@dltech/atlas-model-runtime'
import { ArtifactCredentialService } from './artifact-credential.service'
import {
  HOST_SECRET,
  NOW,
  OWNER,
  controllerOf,
  fixtureCipher,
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

  it('maps an expired oauth connection to the expired code', async () => {
    await seedArtifact({ credentials: ['anthropic:oauth'] })
    await seedAccount({ id: 'claude', provider: 'anthropic', kind: 'oauth' })
    await seedActive({ provider: 'anthropic', accountId: 'claude' })
    const resolver = new ArtifactCredentialResolver({
      db,
      cipher: fixtureCipher,
      tokens: {
        issue: async () => {
          throw new CredentialError({ failure: ECredentialFailure.Expired, message: 'expired' })
        },
      },
    })
    const controller = controllerOf(new ArtifactCredentialService(resolver))

    const failure = controller.handleCredential(
      { action: 'read', subdomain: 'sub1', name: 'anthropic:oauth' },
      HOST_SECRET,
    )

    await expect(failure).rejects.toBeInstanceOf(BadRequestException)
    await expect(failure).rejects.toMatchObject({
      response: { code: EArtifactAiError.Expired },
    })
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
