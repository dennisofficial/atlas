import { describe, expect, test } from 'bun:test'
import {
  ARTIFACT_AI_CREDENTIAL_HEADER,
  ARTIFACT_AI_CREDENTIAL_PATH,
  ArtifactAiError,
  EArtifactAiError,
} from '@dltech/atlas-artifacts'
import { EAuthKind, EAuthProvider } from '@dltech/atlas-core'

import { callArtifactAi } from '../ai-credential'

const SUBDOMAIN = 'k7f2m9qxabcd'

type Call = {
  method: string | undefined
  headers: Record<string, string>
  body: string | undefined
}

const recordedFetch = (response: () => Response): { calls: Call[]; fetchFn: typeof fetch } => {
  const calls: Call[] = []
  const fetchFn = (async (_input: string | URL | Request, init?: RequestInit) => {
    const headers: Record<string, string> = {}
    const raw = init?.headers
    if (raw instanceof Headers) {
      raw.forEach((value, key) => {
        headers[key] = value
      })
    } else if (raw !== undefined) {
      Object.assign(headers, raw)
    }
    calls.push({
      method: init?.method,
      headers,
      body: typeof init?.body === 'string' ? init.body : undefined,
    })
    return response()
  }) as typeof fetch
  return { calls, fetchFn }
}

describe('callArtifactAi', () => {
  test('posts the declared name with the shared secret and the subdomain', async () => {
    const { calls, fetchFn } = recordedFetch(
      () =>
        new Response(
          JSON.stringify({
            provider: EAuthProvider.Gateway,
            kind: EAuthKind.ApiKey,
            accountId: 'acc-1',
            apiKey: 'sk-test',
          }),
          { status: 200 },
        ),
    )

    const credential = await callArtifactAi({
      origin: 'https://api.byatlas.io',
      secret: 'host-secret',
      request: { action: 'read', subdomain: SUBDOMAIN, name: 'gateway' },
      fetchFn,
    })

    expect(credential).toEqual({
      provider: EAuthProvider.Gateway,
      kind: EAuthKind.ApiKey,
      accountId: 'acc-1',
      apiKey: 'sk-test',
    })
    const [call] = calls
    expect(call?.method).toBe('POST')
    expect(call?.headers[ARTIFACT_AI_CREDENTIAL_HEADER]).toBe('host-secret')
    expect(JSON.parse(call?.body ?? '')).toEqual({
      action: 'read',
      subdomain: SUBDOMAIN,
      name: 'gateway',
    })
  })

  test('turns a server error body into a coded error', async () => {
    const { fetchFn } = recordedFetch(
      () =>
        new Response(
          JSON.stringify({ code: EArtifactAiError.NotDeclared, message: 'not declared' }),
          { status: 400 },
        ),
    )

    const failure = callArtifactAi({
      origin: 'https://api.byatlas.io',
      secret: 'host-secret',
      request: { action: 'read', subdomain: SUBDOMAIN, name: 'openai' },
      fetchFn,
    })

    await expect(failure).rejects.toBeInstanceOf(ArtifactAiError)
    await expect(failure).rejects.toMatchObject({ code: EArtifactAiError.NotDeclared })
  })

  test('refuses when the host has no secret configured', async () => {
    await expect(
      callArtifactAi({
        origin: 'https://api.byatlas.io',
        secret: undefined,
        request: { action: 'read', subdomain: SUBDOMAIN, name: 'gateway' },
      }),
    ).rejects.toMatchObject({ code: EArtifactAiError.Unavailable })
  })

  test('rejects a response that is not a credential', async () => {
    const { fetchFn } = recordedFetch(() => new Response(JSON.stringify({ nope: true })))
    await expect(
      callArtifactAi({
        origin: 'https://api.byatlas.io',
        secret: 'host-secret',
        request: { action: 'read', subdomain: SUBDOMAIN, name: 'gateway' },
        fetchFn,
      }),
    ).rejects.toMatchObject({ code: EArtifactAiError.Invalid })
  })
})

test('the credential path is the API route version 1', () => {
  expect(ARTIFACT_AI_CREDENTIAL_PATH).toBe('/v1/artifacts-host/credential')
})
