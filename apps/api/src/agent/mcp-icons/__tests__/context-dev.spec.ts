import { describe, expect, it } from 'bun:test'

import { ContextDevClient, EBrandLookup } from '../context-dev'

const logos = [
  { url: 'https://cdn.test/l.png', type: 'icon', mode: 'light', resolution: { aspect_ratio: 1 } },
  { url: 'https://cdn.test/d.png', type: 'icon', mode: 'dark', resolution: { aspect_ratio: 1 } },
  { bogus: true },
]

const clientOf = (args: {
  respond: () => Response
  apiKey?: string | undefined
  now?: () => number
}) => {
  const requests: { url: string; init?: RequestInit | undefined }[] = []
  const client = new ContextDevClient({
    apiKey: 'apiKey' in args ? args.apiKey : 'key-1',
    now: args.now,
    fetch: async (url, init) => {
      requests.push({ url, init })
      return args.respond()
    },
  })
  return { client, requests }
}

describe('ContextDevClient', () => {
  it('posts a by_domain lookup with the bearer key and picks the logos', async () => {
    const { client, requests } = clientOf({
      respond: () => Response.json({ status: 'ok', brand: { logos } }),
    })

    const result = await client.lookup('linear.app')

    expect(result).toEqual({
      kind: EBrandLookup.Found,
      pick: { light: 'https://cdn.test/l.png', dark: 'https://cdn.test/d.png' },
    })
    expect(requests[0]?.url).toBe('https://api.context.dev/v1/brand/retrieve')
    expect(requests[0]?.init?.method).toBe('POST')
    expect(new Headers(requests[0]?.init?.headers).get('authorization')).toBe('Bearer key-1')
    expect(JSON.parse(String(requests[0]?.init?.body))).toEqual({
      type: 'by_domain',
      domain: 'linear.app',
    })
  })

  it('reads a 400 PROFILE_NOT_FOUND as none', async () => {
    const { client } = clientOf({
      respond: () => Response.json({ error_code: 'PROFILE_NOT_FOUND' }, { status: 400 }),
    })
    expect(await client.lookup('nowhere.test')).toEqual({ kind: EBrandLookup.None })
  })

  it('treats 402 and 429 as transient and backs off for 10 minutes', async () => {
    let clock = 1_000
    const { client, requests } = clientOf({
      respond: () => new Response('', { status: 429 }),
      now: () => clock,
    })

    expect(await client.lookup('a.test')).toEqual({ kind: EBrandLookup.Transient })
    clock += 9 * 60 * 1000
    expect(await client.lookup('a.test')).toEqual({ kind: EBrandLookup.Transient })
    expect(requests).toHaveLength(1)
    clock += 2 * 60 * 1000
    await client.lookup('a.test')
    expect(requests).toHaveLength(2)
  })

  it('treats a 5xx and a network error as transient without a backoff', async () => {
    const { client, requests } = clientOf({ respond: () => new Response('', { status: 503 }) })
    expect(await client.lookup('a.test')).toEqual({ kind: EBrandLookup.Transient })
    await client.lookup('a.test')
    expect(requests).toHaveLength(2)
  })

  it('makes no request and reports none when no key is set', async () => {
    const { client, requests } = clientOf({
      apiKey: undefined,
      respond: () => Response.json({ brand: { logos } }),
    })
    expect(client.isConfigured()).toBe(false)
    expect(await client.lookup('linear.app')).toEqual({ kind: EBrandLookup.None })
    expect(requests).toHaveLength(0)
  })
})
