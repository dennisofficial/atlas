import { describe, expect, mock, test } from 'bun:test'

import { loadArtifactAiEnv } from '../ai-env'
import { fakeFetchOf } from './host-fixtures'

type Reply = () => Response

const fetchOf = (args: { replies: Reply[]; at: { count: number } }): typeof fetch =>
  fakeFetchOf({
    impl: async () => {
      const reply = args.replies[Math.min(args.at.count, args.replies.length - 1)]
      args.at.count += 1
      if (reply === undefined) throw new Error('no reply queued')
      return reply()
    },
  })

const valuesReply =
  (values: Record<string, string>, expiresAt?: string): Reply =>
  () =>
    new Response(JSON.stringify({ values, ...(expiresAt === undefined ? {} : { expiresAt }) }), {
      status: 200,
    })

const envCallOf = (args: {
  subdomain: string
  now: { ms: number }
  at: { count: number }
  replies: Reply[]
}) =>
  loadArtifactAiEnv({
    subdomain: args.subdomain,
    names: ['GATEWAY_KEY'],
    origin: 'https://api.test',
    secret: 'host-secret',
    now: () => args.now.ms,
    fetchFn: fetchOf({ replies: args.replies, at: args.at }),
  })

describe('loadArtifactAiEnv', () => {
  test('reuses the values for a minute', async () => {
    const now = { ms: 0 }
    const at = { count: 0 }
    const replies = [valuesReply({ GATEWAY_KEY: 'gw-1' }), valuesReply({ GATEWAY_KEY: 'gw-2' })]

    const first = await envCallOf({ subdomain: 'cache-reuse', now, at, replies })
    now.ms = 30_000
    const second = await envCallOf({ subdomain: 'cache-reuse', now, at, replies })

    expect(first).toEqual({ GATEWAY_KEY: 'gw-1' })
    expect(second).toEqual({ GATEWAY_KEY: 'gw-1' })
    expect(at.count).toBe(1)
  })

  test('refetches once the minute has passed', async () => {
    const now = { ms: 0 }
    const at = { count: 0 }
    const replies = [valuesReply({ GATEWAY_KEY: 'gw-1' }), valuesReply({ GATEWAY_KEY: 'gw-2' })]

    await envCallOf({ subdomain: 'cache-expire', now, at, replies })
    now.ms = 60_000
    const second = await envCallOf({ subdomain: 'cache-expire', now, at, replies })

    expect(second).toEqual({ GATEWAY_KEY: 'gw-2' })
    expect(at.count).toBe(2)
  })

  test('never holds past the earliest oauth expiry minus the margin', async () => {
    const now = { ms: 0 }
    const at = { count: 0 }
    const expiresAt = new Date(5.5 * 60_000).toISOString()
    const replies = [
      valuesReply({ CLAUDE_TOKEN: 'claude-1' }, expiresAt),
      valuesReply({ CLAUDE_TOKEN: 'claude-2' }, expiresAt),
    ]
    const call = () =>
      loadArtifactAiEnv({
        subdomain: 'expiry-window',
        names: ['CLAUDE_TOKEN'],
        origin: 'https://api.test',
        secret: 'host-secret',
        now: () => now.ms,
        fetchFn: fetchOf({ replies, at }),
      })

    await call()
    now.ms = 20_000
    const cached = await call()
    now.ms = 31_000
    const refreshed = await call()

    expect(cached).toEqual({ CLAUDE_TOKEN: 'claude-1' })
    expect(refreshed).toEqual({ CLAUDE_TOKEN: 'claude-2' })
    expect(at.count).toBe(2)
  })

  test('makes no values and logs when the api refuses', async () => {
    const warn = mock(() => {})
    const original = console.warn
    console.warn = warn
    try {
      const values = await loadArtifactAiEnv({
        subdomain: 'api-fails',
        names: ['GATEWAY_KEY'],
        origin: 'https://api.test',
        secret: 'host-secret',
        now: () => 0,
        fetchFn: fakeFetchOf({ impl: async () => new Response('nope', { status: 500 }) }),
      })

      expect(values).toEqual({})
      expect(warn).toHaveBeenCalledTimes(1)
    } finally {
      console.warn = original
    }
  })

  test('does not cache a failure', async () => {
    const now = { ms: 0 }
    const at = { count: 0 }
    const replies = [
      () => new Response('nope', { status: 500 }),
      valuesReply({ GATEWAY_KEY: 'gw' }),
    ]

    await envCallOf({ subdomain: 'failure-retry', now, at, replies })
    const second = await envCallOf({ subdomain: 'failure-retry', now, at, replies })

    expect(second).toEqual({ GATEWAY_KEY: 'gw' })
    expect(at.count).toBe(2)
  })
})
