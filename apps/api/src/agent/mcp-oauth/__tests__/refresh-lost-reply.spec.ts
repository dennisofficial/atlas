import { describe, expect, it } from 'bun:test'

import { REQUEST_TIMEOUT_MS } from '../ssrf'
import { STALE_ATTEMPT_MS } from '../gateway-timing'
import { LAST_RETRY_START_MS } from '../refresh-retry'
import { refreshAuthorization } from '../token'
import { json, TOKEN_ENDPOINT } from './fixtures'

const NOW = Date.parse('2026-12-28T12:00:00.000Z')

const refreshOver = async (replies: readonly (() => Response)[]) => {
  const sent: (string | null)[] = []
  const refreshed = refreshAuthorization({
    tokenEndpoint: TOKEN_ENDPOINT,
    refreshToken: 'rt-old',
    client: { clientId: 'client-1' },
    nowMs: NOW,
    fetch: async (_url, init) => {
      sent.push(new URLSearchParams(String(init?.body)).get('refresh_token'))
      const reply = replies[sent.length - 1]
      if (reply === undefined) throw new Error('unexpected extra refresh')
      return reply()
    },
  })
  const outcome = await refreshed.then(
    (tokens) => ({ tokens }),
    (error: unknown) => ({ error }),
  )
  return { sent, outcome }
}

const lost = (): Response => {
  throw new TypeError('The socket connection was closed unexpectedly')
}
const rotated = (): Response =>
  json({ access_token: 'at-new', refresh_token: 'rt-new', expires_in: 3600 })

describe('a refresh whose reply is lost', () => {
  it('sends the same refresh token again at once and keeps the rotated tokens', async () => {
    const startedAt = performance.now()

    const { sent, outcome } = await refreshOver([lost, rotated])

    expect(sent).toEqual(['rt-old', 'rt-old'])
    expect(outcome).toMatchObject({ tokens: { accessToken: 'at-new', refreshToken: 'rt-new' } })
    expect(performance.now() - startedAt).toBeLessThan(3_000)
  })

  it('repeats after a gateway error and after a reply cut off mid-body', async () => {
    const { sent, outcome } = await refreshOver([
      () => new Response('bad gateway', { status: 502 }),
      () => new Response('{"access_token":"at-n', { status: 200 }),
      rotated,
    ])

    expect(sent).toHaveLength(3)
    expect(outcome).toMatchObject({ tokens: { accessToken: 'at-new' } })
  })

  it('gives up after two repeats', async () => {
    const { sent, outcome } = await refreshOver([lost, lost, lost])

    expect(sent).toHaveLength(3)
    expect(outcome).toMatchObject({ error: expect.any(TypeError) })
  })

  it('never repeats a refresh the server refused', async () => {
    const refused = await refreshOver([() => json({ error: 'invalid_grant' }, { status: 400 })])
    const throttled = await refreshOver([() => new Response('slow down', { status: 429 })])

    expect(refused.sent).toHaveLength(1)
    expect(refused.outcome).toMatchObject({ error: { code: 'invalid_grant' } })
    expect(throttled.sent).toHaveLength(1)
  })

  it('ends its last repeat before another host may take the refresh over', () => {
    expect(LAST_RETRY_START_MS + REQUEST_TIMEOUT_MS).toBeLessThan(STALE_ATTEMPT_MS)
  })
})
