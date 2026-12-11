import { describe, expect, test } from 'bun:test'

import { ETurnStatus } from '@dltech/atlas-agent'
import { EEffort } from '@dltech/atlas-core'
import { createProviderModel } from '@dltech/atlas-model-runtime'
import type { LanguageModelV4CallOptions, LanguageModelV4StreamPart } from '@ai-sdk/provider'

import { ModelAuthCredentials, type ModelAuth } from '../auth'
import { MissingCredentialsError } from '../errors'
import { createAgent } from '../index'

const ANTHROPIC_REF = { providerId: 'anthropic', modelId: 'claude-sonnet-4-6' }

const sseOf = (events: readonly unknown[]): string =>
  events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('')

const ANTHROPIC_STREAM = sseOf([
  {
    type: 'message_start',
    message: { id: 'm1', model: 'claude-sonnet-4-6', usage: { input_tokens: 3, output_tokens: 0 } },
  },
  { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'hi' } },
  { type: 'content_block_stop', index: 0 },
  { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 1 } },
  { type: 'message_stop' },
])

const OPENAI_RESPONSE = { id: 'r1', created_at: 1, model: 'gpt-5.6' }
const OPENAI_STREAM = sseOf([
  { type: 'response.created', response: OPENAI_RESPONSE },
  {
    type: 'response.output_item.added',
    output_index: 0,
    item: { type: 'message', id: 'msg1', role: 'assistant', status: 'in_progress', content: [] },
  },
  {
    type: 'response.output_text.delta',
    item_id: 'msg1',
    output_index: 0,
    content_index: 0,
    delta: 'hi',
  },
  {
    type: 'response.output_item.done',
    output_index: 0,
    item: {
      type: 'message',
      id: 'msg1',
      role: 'assistant',
      status: 'completed',
      content: [{ type: 'output_text', text: 'hi', annotations: [] }],
    },
  },
  {
    type: 'response.completed',
    response: {
      ...OPENAI_RESPONSE,
      status: 'completed',
      output: [],
      usage: { input_tokens: 3, output_tokens: 3, total_tokens: 6 },
    },
  },
])

const CALL_OPTIONS: LanguageModelV4CallOptions = {
  prompt: [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }],
}

type Reply = { status?: number; body: string; contentType?: string }

const fakeFetch = (replies: readonly Reply[]) => {
  const requests: {
    url: string
    headers: Record<string, string>
    body: unknown
  }[] = []
  const handler = async (input: string | URL | Request, init?: RequestInit) => {
    const headers: Record<string, string> = {}
    new Headers(init?.headers).forEach((value, key) => {
      headers[key.toLowerCase()] = value
    })
    const raw = typeof init?.body === 'string' ? init.body : undefined
    requests.push({
      url: typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
      headers,
      body: raw === undefined ? undefined : JSON.parse(raw),
    })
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

const portModel = (args: {
  ref: { providerId: string; modelId: string }
  auth: () => ModelAuth | undefined
  env?: Record<string, string | undefined>
  fetch: typeof fetch
}) =>
  createProviderModel({
    ref: args.ref,
    credentials: new ModelAuthCredentials({
      providerId: args.ref.providerId,
      env: args.env ?? {},
      latestAuth: args.auth,
    }),
    effort: () => EEffort.Medium,
    fetch: args.fetch,
  })

describe('model auth credentials', () => {
  test('an api key becomes the x-api-key header', async () => {
    const http = fakeFetch([{ body: ANTHROPIC_STREAM }])
    const model = portModel({
      ref: ANTHROPIC_REF,
      auth: () => ({ apiKey: 'sk-ant-1' }),
      fetch: http.fetch,
    })

    await drain((await model.doStream(CALL_OPTIONS)).stream)

    expect(http.requests[0]?.headers['x-api-key']).toBe('sk-ant-1')
    expect(http.requests[0]?.headers.authorization).toBeUndefined()
  })

  test('an oauth access token becomes a bearer with the oauth beta header', async () => {
    const http = fakeFetch([{ body: ANTHROPIC_STREAM }])
    const model = portModel({
      ref: ANTHROPIC_REF,
      auth: () => ({ accessToken: 'oat-1' }),
      fetch: http.fetch,
    })

    await drain((await model.doStream(CALL_OPTIONS)).stream)

    expect(http.requests[0]?.headers.authorization).toBe('Bearer oat-1')
    expect(http.requests[0]?.headers['anthropic-beta']).toContain('oauth-2025-04-20')
    expect(http.requests[0]?.headers['x-api-key']).toBeUndefined()
  })

  test('a changed auth object swaps the header on the next request', async () => {
    let auth: ModelAuth = { apiKey: 'one' }
    const http = fakeFetch([{ body: ANTHROPIC_STREAM }, { body: ANTHROPIC_STREAM }])
    const model = portModel({ ref: ANTHROPIC_REF, auth: () => auth, fetch: http.fetch })

    await drain((await model.doStream(CALL_OPTIONS)).stream)
    auth = { apiKey: 'two' }
    await drain((await model.doStream(CALL_OPTIONS)).stream)

    expect(http.requests.map((request) => request.headers['x-api-key'])).toEqual(['one', 'two'])
  })

  test('a refused oauth token calls the token function again and retries', async () => {
    let calls = 0
    const accessToken = async () => {
      calls += 1
      return { accessToken: `oat-${calls}` }
    }
    const auth: ModelAuth = { accessToken }
    const http = fakeFetch([refused, { body: ANTHROPIC_STREAM }])
    const model = portModel({ ref: ANTHROPIC_REF, auth: () => auth, fetch: http.fetch })

    await drain((await model.doStream(CALL_OPTIONS)).stream)

    expect(calls).toBe(2)
    expect(http.requests.map((request) => request.headers.authorization)).toEqual([
      'Bearer oat-1',
      'Bearer oat-2',
    ])
  })

  test('a missing env key names the provider and the variable', async () => {
    const port = new ModelAuthCredentials({
      providerId: 'anthropic',
      env: {},
      latestAuth: () => undefined,
    })

    await expect(port.read()).rejects.toThrow(MissingCredentialsError)
    await expect(port.read()).rejects.toThrow('ANTHROPIC_API_KEY')
  })
})

describe('agent model auth', () => {
  test('a model function whose auth changes swaps the header without rebuilding the port', async () => {
    let key = 'one'
    const http = fakeFetch([{ body: ANTHROPIC_STREAM }, { body: ANTHROPIC_STREAM }])
    const agent = createAgent({
      model: () => ({
        name: 'anthropic/claude-sonnet-4-6',
        auth: { apiKey: key },
        fetch: http.fetch,
      }),
    })

    const first = await agent.send('hi')
    key = 'two'
    const second = await agent.send('again')

    expect(first.status).toBe(ETurnStatus.Completed)
    expect(second.status).toBe(ETurnStatus.Completed)
    expect(http.requests.map((request) => request.headers['x-api-key'])).toEqual(['one', 'two'])
  })

  test('switching from an anthropic model to an openai model carries each its own auth', async () => {
    let useOpenAi = false
    const http = fakeFetch([{ body: ANTHROPIC_STREAM }, { body: OPENAI_STREAM }])
    const agent = createAgent({
      model: () =>
        useOpenAi
          ? { name: 'openai/gpt-5.6', auth: { apiKey: 'sk-openai' }, fetch: http.fetch }
          : { name: 'anthropic/claude-sonnet-4-6', auth: { apiKey: 'sk-ant' }, fetch: http.fetch },
    })

    await agent.send('hi')
    useOpenAi = true
    await agent.send('hi again')

    expect(http.requests[0]?.headers['x-api-key']).toBe('sk-ant')
    expect(http.requests[1]?.headers.authorization).toBe('Bearer sk-openai')
  })
})
