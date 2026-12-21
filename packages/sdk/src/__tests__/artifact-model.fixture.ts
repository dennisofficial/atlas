import type { LanguageModelV4CallOptions, LanguageModelV4StreamPart } from '@ai-sdk/provider'
import { EAuthKind, EAuthProvider } from '@dltech/atlas-core'

import type { ArtifactAi, ArtifactAiCredential } from '../artifact-model'

export const CALL_OPTIONS: LanguageModelV4CallOptions = {
  prompt: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
}

const sse = (events: readonly unknown[]): string =>
  events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('')

export const STREAM = sse([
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

export const fakeFetch = (replies: readonly Reply[]) => {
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

export const oauthOf = (token: string, accountId = 'acc-1'): ArtifactAiCredential => ({
  provider: EAuthProvider.Anthropic,
  kind: EAuthKind.Oauth,
  accountId,
  accessToken: token,
  expiresAt: '2099-01-01T00:00:00.000Z',
})

export const apiKeyOf = (key: string): ArtifactAiCredential => ({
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

export const fakeAi = (args: {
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

export const drain = async (stream: ReadableStream<LanguageModelV4StreamPart>): Promise<string> => {
  const parts: LanguageModelV4StreamPart[] = []
  for (const reader = stream.getReader(); ; ) {
    const { done, value } = await reader.read()
    if (done) return textOf(parts)
    parts.push(value)
  }
}
