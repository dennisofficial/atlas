import { describe, expect, it, beforeEach } from 'bun:test'
import { db } from '@dltech/atlas-db'
import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'
import { EArtifactAiError } from '@dltech/atlas-artifacts'
import { BadRequestException, UnauthorizedException } from '@nestjs/common'
import { CredentialError, ECredentialFailure } from '@dltech/atlas-model-runtime'

import { ArtifactCredentialResolver } from '../../../agent'
import { ArtifactCredentialService } from './artifact-credential.service'
import { EBuildStatus } from './artifact-versions'
import {
  HOST_SECRET,
  NOW,
  OWNER,
  controllerOf,
  fixtureBlobs,
  fixtureCipher,
  grantFetch,
  seedAccount,
  seedActive,
  seedArtifact,
  seedConnection,
  seedNewerVersion,
  serviceOf,
} from './artifact-credential.fixture'

useTestDatabase()

beforeEach(async () => {
  fixtureBlobs.reset()
  await seedUser({ db, id: OWNER })
})

const envOf = () => ({ action: 'env' as const, subdomain: 'sub1' })

describe('artifact ai env', () => {
  it('refuses an artifact that declares no ai.env', async () => {
    await seedArtifact({})

    await expect(serviceOf(grantFetch().fetchFn).handle(envOf())).rejects.toMatchObject({
      code: EArtifactAiError.NotDeclared,
    })
  })

  it('answers artifact-not-found for an unknown subdomain', async () => {
    await expect(
      serviceOf(grantFetch().fetchFn).handle({ action: 'env', subdomain: 'missing' }),
    ).rejects.toMatchObject({ code: EArtifactAiError.ArtifactNotFound })
  })

  it('answers the api key and oauth values under the declared names', async () => {
    await seedArtifact({
      env: { GATEWAY_KEY: 'gateway', CLAUDE_TOKEN: 'anthropic:oauth' },
    })
    await seedAccount({ id: 'gw', provider: 'gateway', kind: 'api-key', apiKey: 'gw-key' })
    await seedActive({ provider: 'gateway', accountId: 'gw' })
    await seedAccount({ id: 'claude', provider: 'anthropic', kind: 'oauth' })
    await seedActive({ provider: 'anthropic', accountId: 'claude' })
    await seedConnection({})

    const answer = await serviceOf(grantFetch().fetchFn).handle(envOf())

    expect(answer.values).toEqual({ GATEWAY_KEY: 'gw-key', CLAUDE_TOKEN: 'at-stored' })
    expect(answer.expiresAt).toBe(new Date(NOW + 3_600_000).toISOString())
  })

  it('adds the provider account id for an openai oauth name', async () => {
    await seedArtifact({ env: { CODEX_TOKEN: 'openai:oauth' } })
    await seedAccount({
      id: 'codex',
      provider: 'openai',
      kind: 'oauth',
      connectionId: 'conn-openai',
    })
    await seedActive({ provider: 'openai', accountId: 'codex' })
    await seedConnection({ id: 'conn-openai', provider: 'openai', providerAccountId: 'chatgpt-1' })

    const answer = await serviceOf(grantFetch().fetchFn).handle(envOf())

    expect(answer.values).toEqual({
      CODEX_TOKEN: 'at-stored',
      CODEX_TOKEN_ACCOUNT_ID: 'chatgpt-1',
    })
  })

  it('omits a name it cannot resolve and keeps the rest', async () => {
    await seedArtifact({ env: { CLAUDE_TOKEN: 'anthropic:oauth', GATEWAY_KEY: 'gateway' } })
    await seedAccount({ id: 'gw', provider: 'gateway', kind: 'api-key', apiKey: 'gw-key' })
    await seedActive({ provider: 'gateway', accountId: 'gw' })

    const answer = await serviceOf(grantFetch().fetchFn).handle(envOf())

    expect(answer.values).toEqual({ GATEWAY_KEY: 'gw-key' })
  })

  it('omits a name whose oauth connection expired', async () => {
    await seedArtifact({ env: { CLAUDE_TOKEN: 'anthropic:oauth', GATEWAY_KEY: 'gateway' } })
    await seedAccount({ id: 'claude', provider: 'anthropic', kind: 'oauth' })
    await seedActive({ provider: 'anthropic', accountId: 'claude' })
    await seedAccount({ id: 'gw', provider: 'gateway', kind: 'api-key', apiKey: 'gw-key' })
    const resolver = new ArtifactCredentialResolver({
      db,
      cipher: fixtureCipher,
      tokens: {
        issue: async () => {
          throw new CredentialError({ failure: ECredentialFailure.Expired, message: 'expired' })
        },
      },
    })

    const answer = await new ArtifactCredentialService(fixtureBlobs, resolver).handle(envOf())

    expect(answer.values).toEqual({ GATEWAY_KEY: 'gw-key' })
  })

  it('reads the live version while a newer build is open', async () => {
    await seedArtifact({ env: { GATEWAY_KEY: 'gateway' } })
    await seedNewerVersion({
      version: 2,
      status: EBuildStatus.Building,
      env: { OTHER_KEY: 'gateway' },
    })
    await seedAccount({ id: 'gw', provider: 'gateway', kind: 'api-key', apiKey: 'gw-key' })
    await seedActive({ provider: 'gateway', accountId: 'gw' })

    const answer = await serviceOf(grantFetch().fetchFn).handle(envOf())

    expect(answer.values).toEqual({ GATEWAY_KEY: 'gw-key' })
  })

  it('reads the live version after a newer push failed', async () => {
    await seedArtifact({ env: { GATEWAY_KEY: 'gateway' } })
    await seedNewerVersion({
      version: 2,
      status: EBuildStatus.Failed,
      env: { OTHER_KEY: 'gateway' },
    })
    await seedAccount({ id: 'gw', provider: 'gateway', kind: 'api-key', apiKey: 'gw-key' })
    await seedActive({ provider: 'gateway', accountId: 'gw' })

    const answer = await serviceOf(grantFetch().fetchFn).handle(envOf())

    expect(answer.values).toEqual({ GATEWAY_KEY: 'gw-key' })
  })

  it('declares nothing while no version is live yet', async () => {
    await seedArtifact({ env: { GATEWAY_KEY: 'gateway' } })
    await seedNewerVersion({ version: 2, status: EBuildStatus.Building })
    fixtureBlobs.reset()

    await expect(serviceOf(grantFetch().fetchFn).handle(envOf())).rejects.toMatchObject({
      code: EArtifactAiError.NotDeclared,
    })
  })
})

describe('artifact credential controller', () => {
  it('refuses a request with the wrong shared secret', async () => {
    const controller = controllerOf(serviceOf(grantFetch().fetchFn))

    await expect(controller.handleCredential(envOf(), 'wrong-secret')).rejects.toBeInstanceOf(
      UnauthorizedException,
    )
  })

  it('maps a not-declared artifact to a bad request carrying its code', async () => {
    await seedArtifact({})
    const controller = controllerOf(serviceOf(grantFetch().fetchFn))

    const failure = controller.handleCredential(envOf(), HOST_SECRET)

    await expect(failure).rejects.toBeInstanceOf(BadRequestException)
    await expect(failure).rejects.toMatchObject({
      response: { code: EArtifactAiError.NotDeclared },
    })
  })

  it('answers the env values to the host', async () => {
    await seedArtifact({ env: { GATEWAY_KEY: 'gateway' } })
    await seedAccount({
      id: 'gw',
      provider: 'gateway',
      kind: 'api-key',
      apiKey: 'gw-key',
    })
    const controller = controllerOf(serviceOf(grantFetch().fetchFn))

    const answer = await controller.handleCredential(envOf(), HOST_SECRET)

    expect(answer).toEqual({ values: { GATEWAY_KEY: 'gw-key' } })
  })
})
