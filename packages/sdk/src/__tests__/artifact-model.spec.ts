import type { LanguageModelV4CallOptions, LanguageModelV4StreamPart } from '@ai-sdk/provider'
import { EAuthKind, EAuthProvider, EEffort } from '@dltech/atlas-core'
import { describe, expect, test } from 'bun:test'

import { artifactModel, type ArtifactAi, type ArtifactAiCredential } from '../artifact-model'

const CALL_OPTIONS: LanguageModelV4CallOptions = {
  prompt: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
}

const sse = (events: readonly unknown[]): string =>
  events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('')

const STREAM = sse([
  {
    type: 'message_start',
    message: { id: 'm1', model: 'claude-sonnet-4-6', usage: { input_tokens: 3, output_tokens: 0 } },
  },
  { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'hello' } },
  { type: 'content_block_stop', index: 0 },
  { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 1 } },
  { type: 'message_stop' },
])

type Reply = { status?: number; body: string; contentType?: string }

const fakeFetch = (replies: readonly Reply[]) => {
  const requests: { headers: Record<string, string> }[] = []
  const fetchFn = (async (_input: string | URL | Request, init?: RequestInit) => {
    const headers: Record<string, string> = {}
    new Headers(init?.headers).forEach((value, key) => {
      headers[key.toLowerCase()] = value
    })
    requests.push({ headers })
    const reply = replies[Math.min(requests.length - 1, replies.length - 1)]
    if (reply === undefined) throw new Error('no reply queued')
    return new Response(reply.body, {
      status: reply.status ?? 200,
      headers: { 'content-type': reply.contentType ?? 'text/event-stream' },
    })
  }) as typeof fetch
  return { requests, fetchFn }
}

const oauthOf = (token: string, accountId = 'acc-1'): ArtifactAiCredential => ({
  provider: EAuthProvider.Anthropic,
  kind: EAuthKind.Oauth,
  accountId,
  accessToken: token,
  expiresAt: '2099-01-01T00:00:00.000Z',
})

const apiKeyOf = (key: string): ArtifactAiCredential => ({
  provider: EAuthProvider.Anthropic,
  kind: EAuthKind.ApiKey,
  accountId: 'acc-key',
  apiKey: key,
})

type FakeAi = ArtifactAi & {
  readonly credentialNames: string[]
  readonly refreshed: ArtifactAiCredential[]
  readonly rotated: { credential: ArtifactAiCredential; tried: string[] }[]
}

const fakeAi = (args: {
  credential: ArtifactAiCredential
  refreshed?: ArtifactAiCredential
  rotated?: ArtifactAiCredential
}): FakeAi => {
  const credentialNames: string[] = []
  const refreshed: ArtifactAiCredential[] = []
  const rotated: { credential: ArtifactAiCredential; tried: string[] }[] = []
  return {
    credentialNames,
    refreshed,
    rotated,
    credential: async (name) => {
      credentialNames.push(name)
      return args.credential
    },
    refresh: async (credential) => {
      refreshed.push(credential)
      if (args.refreshed === undefined) throw new Error('no refresh queued')
      return args.refreshed
    },
    rotate: async (credential, tried) => {
      rotated.push({ credential, tried: tried ?? [] })
      if (args.rotated === undefined) throw new Error('no rotation queued')
      return args.rotated
    },
  }
}

const textOf = (parts: readonly LanguageModelV4StreamPart[]): string =>
  parts.flatMap((part) => (part.type === 'text-delta' ? [part.delta] : [])).join('')

const drain = async (stream: ReadableStream<LanguageModelV4StreamPart>): Promise<string> => {
  const parts: LanguageModelV4StreamPart[] = []
  for (const reader = stream.getReader(); ; ) {
    const { done, value } = await reader.read()
    if (done) return textOf(parts)
    parts.push(value)
  }
}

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
