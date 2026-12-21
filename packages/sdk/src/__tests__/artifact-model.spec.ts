import { describe, expect, test } from 'bun:test'

import { artifactModel, type ArtifactModelArgs } from '../artifact-model'
import { CALL_OPTIONS, STREAM, drain, fakeFetch } from './artifact-model.fixture'

const documented: ArtifactModelArgs = {
  provider: 'anthropic',
  kind: 'oauth',
  token: 'sk-ant-oat-1',
  model: 'claude-sonnet-4-6',
  effort: 'medium',
}

describe('artifactModel', () => {
  test('accepts the plain strings an artifact author writes', () => {
    expect(documented.provider).toBe('anthropic')
  })

  test('sends an anthropic plan token with the oauth shaping', async () => {
    const http = fakeFetch([{ body: STREAM }])
    const model = artifactModel({
      provider: 'anthropic',
      kind: 'oauth',
      token: 'sk-ant-oat-1',
      model: 'claude-sonnet-4-6',
      fetch: http.fetchFn,
    })

    const text = await drain((await model.doStream(CALL_OPTIONS)).stream)

    expect(text).toBe('hello')
    expect(http.requests[0]?.headers.authorization).toBe('Bearer sk-ant-oat-1')
    expect(http.requests[0]?.headers['anthropic-beta']).toBe('oauth-2025-04-20')
    expect(http.requests[0]?.headers['x-api-key']).toBeUndefined()
  })

  test('sends an anthropic api key as the key header', async () => {
    const http = fakeFetch([{ body: STREAM }])
    const model = artifactModel({
      provider: 'anthropic',
      kind: 'api-key',
      token: 'sk-ant-api-1',
      model: 'claude-sonnet-4-6',
      fetch: http.fetchFn,
    })

    await drain((await model.doStream(CALL_OPTIONS)).stream)

    expect(http.requests[0]?.headers['x-api-key']).toBe('sk-ant-api-1')
    expect(http.requests[0]?.headers.authorization).toBeUndefined()
  })

  test('does not retry a refused token because the worker cannot refresh it', async () => {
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
    const model = artifactModel({
      provider: 'anthropic',
      kind: 'oauth',
      token: 'stale',
      model: 'claude-sonnet-4-6',
      fetch: http.fetchFn,
    })

    await expect(model.doStream(CALL_OPTIONS)).rejects.toBeDefined()
    expect(http.requests).toHaveLength(1)
  })

  test('rejects a provider it cannot build', () => {
    expect(() =>
      artifactModel({
        provider: 'typesafe',
        kind: 'api-key',
        token: 'x',
        model: 'm',
      }),
    ).toThrow()
  })
})
