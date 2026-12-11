import { describe, expect, test } from 'bun:test'

import { EEffort } from '@dltech/atlas-core'
import { ETurnStatus } from '@dltech/atlas-agent'
import { createProviderModel } from '@dltech/atlas-model-runtime'
import type { LanguageModelV4CallOptions, LanguageModelV4StreamPart } from '@ai-sdk/provider'

import { createCredentialRegistry } from '../auth'
import { MissingCredentialsError } from '../errors'
import { createAgent } from '../index'

const REF = { providerId: 'anthropic', modelId: 'claude-sonnet-4-6' }

const STREAM = [
  {
    type: 'message_start',
    message: { id: 'm1', model: 'claude-sonnet-4-6', usage: { input_tokens: 3, output_tokens: 0 } },
  },
  { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'hi' } },
  { type: 'content_block_stop', index: 0 },
  { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 1 } },
  { type: 'message_stop' },
]
  .map((event) => `data: ${JSON.stringify(event)}\n\n`)
  .join('')

const CALL_OPTIONS: LanguageModelV4CallOptions = {
  prompt: [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }],
}

type Reply = { status?: number; body: string; contentType?: string }

const fakeFetch = (replies: readonly Reply[]) => {
  const requests: { headers: Record<string, string>; body: unknown }[] = []
  const handler = async (input: string | URL | Request, init?: RequestInit) => {
    const headers: Record<string, string> = {}
    new Headers(init?.headers).forEach((value, key) => {
      headers[key.toLowerCase()] = value
    })
    const raw = typeof init?.body === 'string' ? init.body : undefined
    requests.push({ headers, body: raw === undefined ? undefined : JSON.parse(raw) })
    const reply = replies[Math.min(requests.length - 1, replies.length - 1)]
    if (reply === undefined) throw new Error('no reply queued')
    return new Response(reply.body, {
      status: reply.status ?? 200,
      headers: { 'content-type': reply.contentType ?? 'text/event-stream' },
    })
  }
  return { requests, fetch: handler as typeof fetch }
}

const drain = async (stream: ReadableStream<LanguageModelV4StreamPart>) => {
  const parts: LanguageModelV4StreamPart[] = []
  for (const reader = stream.getReader(); ; ) {
    const { done, value } = await reader.read()
    if (done) return parts
    parts.push(value)
  }
}

const refused = {
  status: 401,
  contentType: 'application/json',
  body: JSON.stringify({
    type: 'error',
    error: { type: 'authentication_error', message: 'invalid token' },
  }),
}

describe('credential registry', () => {
  test('an api key becomes the x-api-key header', async () => {
    const registry = createCredentialRegistry({
      auth: { anthropic: { apiKey: 'sk-ant-1' } },
      env: {},
    })
    const http = fakeFetch([{ body: STREAM }])
    const model = createProviderModel({
      ref: REF,
      credentials: registry.port('anthropic'),
      effort: () => EEffort.Medium,
      fetch: http.fetch,
    })

    await drain((await model.doStream(CALL_OPTIONS)).stream)

    expect(http.requests[0]?.headers['x-api-key']).toBe('sk-ant-1')
    expect(http.requests[0]?.headers.authorization).toBeUndefined()
  })

  test('an oauth access token becomes a bearer with the oauth beta header', async () => {
    const registry = createCredentialRegistry({
      auth: { anthropic: { accessToken: 'oat-1' } },
      env: {},
    })
    const http = fakeFetch([{ body: STREAM }])
    const model = createProviderModel({
      ref: REF,
      credentials: registry.port('anthropic'),
      effort: () => EEffort.Medium,
      fetch: http.fetch,
    })

    await drain((await model.doStream(CALL_OPTIONS)).stream)

    expect(http.requests[0]?.headers.authorization).toBe('Bearer oat-1')
    expect(http.requests[0]?.headers['anthropic-beta']).toContain('oauth-2025-04-20')
    expect(http.requests[0]?.headers['x-api-key']).toBeUndefined()
  })

  test('an auth function swaps the header on the next request', async () => {
    let key = 'one'
    const registry = createCredentialRegistry({ auth: () => ({ apiKey: key }), env: {} })
    const http = fakeFetch([{ body: STREAM }, { body: STREAM }])
    const model = createProviderModel({
      ref: REF,
      credentials: registry.port('anthropic'),
      effort: () => EEffort.Medium,
      fetch: http.fetch,
    })

    await drain((await model.doStream(CALL_OPTIONS)).stream)
    key = 'two'
    await drain((await model.doStream(CALL_OPTIONS)).stream)

    expect(http.requests.map((request) => request.headers['x-api-key'])).toEqual(['one', 'two'])
  })

  test('a refused oauth token calls the token function again and retries', async () => {
    let calls = 0
    const accessToken = async () => {
      calls += 1
      return { accessToken: `oat-${calls}` }
    }
    const registry = createCredentialRegistry({ auth: { anthropic: { accessToken } }, env: {} })
    const http = fakeFetch([refused, { body: STREAM }])
    const model = createProviderModel({
      ref: REF,
      credentials: registry.port('anthropic'),
      effort: () => EEffort.Medium,
      fetch: http.fetch,
    })

    await drain((await model.doStream(CALL_OPTIONS)).stream)

    expect(calls).toBe(2)
    expect(http.requests.map((request) => request.headers.authorization)).toEqual([
      'Bearer oat-1',
      'Bearer oat-2',
    ])
  })

  test('a missing env key names the provider and the variable', async () => {
    const registry = createCredentialRegistry({ env: {} })

    await expect(registry.port('anthropic').read()).rejects.toThrow(MissingCredentialsError)
    await expect(registry.port('anthropic').read()).rejects.toThrow('ANTHROPIC_API_KEY')
  })
})

describe('agent auth function', () => {
  test('swaps the auth header on the next request', async () => {
    let key = 'one'
    const http = fakeFetch([{ body: STREAM }, { body: STREAM }])
    const agent = createAgent({
      model: { name: 'anthropic/claude-sonnet-4-6', fetch: http.fetch },
      auth: () => ({ apiKey: key }),
    })

    const first = await agent.send('hi')
    key = 'two'
    const second = await agent.send('again')

    expect(first.status).toBe(ETurnStatus.Completed)
    expect(second.status).toBe(ETurnStatus.Completed)
    expect(http.requests.map((request) => request.headers['x-api-key'])).toEqual(['one', 'two'])
  })
})
