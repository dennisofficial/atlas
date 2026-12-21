import { EEffort } from '@dltech/atlas-core'
import { describe, expect, test } from 'bun:test'

import { artifactModel, type ArtifactAi, type ArtifactAiCredential } from '../artifact-model'
import {
  CALL_OPTIONS,
  STREAM,
  apiKeyOf,
  drain,
  fakeAi,
  fakeFetch,
  oauthOf,
} from './artifact-model.fixture'

describe('artifactModel', () => {
  test('reads the declared credential and sends it to the provider', async () => {
    const http = fakeFetch([{ body: STREAM }])
    const ai = fakeAi({ credential: apiKeyOf('sk-ant-1') })
    const model = artifactModel({
      ai,
      credential: 'anthropic:api-key',
      model: 'claude-sonnet-4-6',
      fetch: http.fetchFn,
    })

    const text = await drain((await model.doStream(CALL_OPTIONS)).stream)

    expect(text).toBe('hello')
    expect(ai.credentialNames).toEqual(['anthropic:api-key'])
    expect(http.requests[0]?.headers['x-api-key']).toBe('sk-ant-1')
  })

  test('refreshes the credential once the server refuses it, then retries', async () => {
    const http = fakeFetch([
      {
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({
          type: 'error',
          error: { type: 'authentication_error', message: 'token expired' },
        }),
      },
      { body: STREAM },
    ])
    const ai = fakeAi({ credential: oauthOf('stale'), refreshed: oauthOf('fresh') })
    const model = artifactModel({
      ai,
      credential: 'anthropic:oauth',
      model: 'claude-sonnet-4-6',
      fetch: http.fetchFn,
    })

    const text = await drain((await model.doStream(CALL_OPTIONS)).stream)

    expect(text).toBe('hello')
    expect(ai.refreshed).toHaveLength(1)
    expect(http.requests[1]?.headers.authorization).toBe('Bearer fresh')
  })

  test('refreshes the credential the provider refused, even after the reuse window', async () => {
    const clock = { ms: 0 }
    const reads = [oauthOf('token-a', 'acc-a'), oauthOf('token-b', 'acc-b')]
    const refreshed: ArtifactAiCredential[] = []
    const ai: ArtifactAi = {
      credential: async () => reads.shift() ?? oauthOf('later', 'acc-z'),
      refresh: async (credential) => {
        refreshed.push(credential)
        return oauthOf('token-a2', 'acc-a')
      },
      rotate: async () => {
        throw new Error('no rotation queued')
      },
    }
    const http = fakeFetch([
      {
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({
          type: 'error',
          error: { type: 'authentication_error', message: 'token expired' },
        }),
      },
      { body: STREAM },
    ])
    const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
      const response = await http.fetchFn(input, init)
      clock.ms = 61_000
      return response
    }) as typeof fetch
    const model = artifactModel({
      ai,
      credential: 'anthropic:oauth',
      model: 'claude-sonnet-4-6',
      fetch: fetchFn,
      now: () => clock.ms,
    })

    await drain((await model.doStream(CALL_OPTIONS)).stream)

    expect(refreshed.map((credential) => credential.accountId)).toEqual(['acc-a'])
    expect(refreshed[0]).toMatchObject({
      provider: 'anthropic',
      kind: 'oauth',
      accessToken: 'token-a',
    })
  })

  test('rotates the active account on a credential-scoped quota failure', async () => {
    const http = fakeFetch([
      {
        status: 402,
        contentType: 'application/json',
        body: JSON.stringify({
          type: 'error',
          error: { type: 'invalid_request_error', message: 'payment required' },
        }),
      },
      { body: STREAM },
    ])
    const ai = fakeAi({
      credential: oauthOf('first', 'acc-1'),
      rotated: oauthOf('second', 'acc-2'),
    })
    const model = artifactModel({
      ai,
      credential: 'anthropic:oauth',
      model: 'claude-sonnet-4-6',
      effort: EEffort.Medium,
      fetch: http.fetchFn,
    })

    const text = await drain((await model.doStream(CALL_OPTIONS)).stream)

    expect(text).toBe('hello')
    expect(ai.rotated).toHaveLength(1)
    expect(ai.rotated[0]?.tried).toEqual(['acc-1'])
    expect(http.requests[1]?.headers.authorization).toBe('Bearer second')
  })

  test('rethrows the provider failure when no account is left to rotate to', async () => {
    const http = fakeFetch([
      {
        status: 402,
        contentType: 'application/json',
        body: JSON.stringify({
          type: 'error',
          error: { type: 'invalid_request_error', message: 'payment required' },
        }),
      },
    ])
    const ai = fakeAi({ credential: oauthOf('only', 'acc-1') })
    const model = artifactModel({
      ai,
      credential: 'anthropic:oauth',
      model: 'claude-sonnet-4-6',
      fetch: http.fetchFn,
    })

    await expect(model.doStream(CALL_OPTIONS)).rejects.toMatchObject({ statusCode: 402 })
    expect(ai.rotated).toHaveLength(1)
  })

  test('stops rotating when the next account was already tried', async () => {
    const http = fakeFetch([
      {
        status: 402,
        contentType: 'application/json',
        body: JSON.stringify({
          type: 'error',
          error: { type: 'invalid_request_error', message: 'payment required' },
        }),
      },
    ])
    const ai = fakeAi({
      credential: oauthOf('first', 'acc-1'),
      rotated: oauthOf('first', 'acc-1'),
    })
    const model = artifactModel({
      ai,
      credential: 'anthropic:oauth',
      model: 'claude-sonnet-4-6',
      fetch: http.fetchFn,
    })

    await expect(model.doStream(CALL_OPTIONS)).rejects.toMatchObject({ statusCode: 402 })
    expect(ai.rotated).toHaveLength(1)
  })

  test('reads the credential again once the reuse window has passed', async () => {
    const http = fakeFetch([{ body: STREAM }])
    const ai = fakeAi({ credential: apiKeyOf('sk-ant-1') })
    const clock = { ms: 0 }
    const model = artifactModel({
      ai,
      credential: 'anthropic:api-key',
      model: 'claude-sonnet-4-6',
      fetch: http.fetchFn,
      now: () => clock.ms,
    })

    await drain((await model.doStream(CALL_OPTIONS)).stream)
    clock.ms = 30_000
    await drain((await model.doStream(CALL_OPTIONS)).stream)
    clock.ms = 61_000
    await drain((await model.doStream(CALL_OPTIONS)).stream)

    expect(ai.credentialNames).toEqual(['anthropic:api-key', 'anthropic:api-key'])
  })

  test('rejects a credential the artifact did not declare', () => {
    expect(() =>
      artifactModel({ ai: fakeAi({ credential: oauthOf('t') }), credential: 'nope', model: 'x' }),
    ).toThrow()
  })
})
