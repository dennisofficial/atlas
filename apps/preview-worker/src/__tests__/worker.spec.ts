import { describe, expect, it } from 'bun:test'

import { handlePreviewRequest } from '../worker'
import { SCRIPT_SOURCE, scriptHash } from '../script'
import type { TunnelWait } from '../tunnel-wait'

const HOST = 'https://3000-abcdefghij.byatlas.dev'
const INSTANT_TUNNEL_WAIT: TunnelWait = {
  budgetMs: 0,
  tries: 1,
  intervalMs: 0,
  now: () => 0,
  sleep: async () => undefined,
}

function recorder(response: () => Response) {
  const seen: Request[] = []
  return {
    seen,
    upstream: async (request: Request) => {
      seen.push(request)
      return response()
    },
  }
}

async function run(args: {
  url: string
  init?: RequestInit
  response: () => Response
  domain?: string
  tunnelWait?: TunnelWait
}) {
  const { url, init, response, domain, tunnelWait } = args
  const upstream = recorder(response)
  const result = await handlePreviewRequest({
    request: new Request(url, init),
    upstream: upstream.upstream,
    domain,
    tunnelWait,
  })
  return { result, seen: upstream.seen }
}

describe('host gate', () => {
  it.each([
    'https://3000-abcdefghij.byatlas.dev.evil.com/',
    'https://evil.com/',
    'https://byatlas.dev/',
    'https://x.3000-abcdefghij.byatlas.dev/',
    'https://3000-abcdefghij.byatlas.dev@evil.com/',
    'https://evil.com/3000-abcdefghij.byatlas.dev',
    'https://3000-abcdefghi.byatlas.dev/',
    'https://3000-abcdefghij.byatlas.io/',
    'http://localhost:3000/',
  ])('answers 404 and never fetches %p', async (url) => {
    const { result, seen } = await run({ url, response: () => new Response('secret') })
    expect(result.status).toBe(404)
    expect(await result.text()).not.toContain('secret')
    expect(seen).toHaveLength(0)
  })

  it('never fetches for a Host header spoof on a non-matching url', async () => {
    const { result, seen } = await run({
      url: 'https://evil.com/',
      init: { headers: { host: '3000-abcdefghij.byatlas.dev' } },
      response: () => new Response('secret'),
    })
    expect(result.status).toBe(404)
    expect(seen).toHaveLength(0)
  })

  it('reads the domain it gates on, and refuses the default domain when another is set', async () => {
    const domain = 'preview.example.dev'
    const proxied = await run({
      url: 'https://3000-abcdefghij.preview.example.dev/api',
      response: () => new Response('ok'),
      domain,
    })
    const refused = await run({
      url: `${HOST}/api`,
      response: () => new Response('secret'),
      domain,
    })
    expect(proxied.result.status).toBe(200)
    expect(proxied.seen).toHaveLength(1)
    expect(refused.result.status).toBe(404)
    expect(refused.seen).toHaveLength(0)
  })

  it('proxies a matching host once with the original request', async () => {
    const { result, seen } = await run({
      url: `${HOST}/api?x=1`,
      response: () => new Response('ok', { headers: { 'content-type': 'text/plain' } }),
    })
    expect(result.status).toBe(200)
    expect(await result.text()).toBe('ok')
    expect(seen).toHaveLength(1)
    expect(seen[0]?.url).toBe(`${HOST}/api?x=1`)
  })
})

describe('response headers', () => {
  it('drops X-Frame-Options and only the frame-ancestors directive', async () => {
    const { result } = await run({
      url: `${HOST}/`,
      response: () =>
        new Response('{}', {
          headers: {
            'content-type': 'application/json',
            'x-frame-options': 'DENY',
            'content-security-policy': "default-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
          },
        }),
    })
    expect(result.headers.get('x-frame-options')).toBeNull()
    expect(result.headers.get('content-security-policy')).toBe("default-src 'self' 'unsafe-inline'")
  })

  const twoCookies = () => {
    const headers = new Headers({ 'content-type': 'application/json' })
    headers.append('set-cookie', 'a=1; SameSite=Lax; HttpOnly')
    headers.append('set-cookie', 'b=2')
    return new Response('{}', { headers })
  }

  it.each(['empty', 'iframe'])(
    'rewrites every Set-Cookie for a cross-site %p request',
    async (destination) => {
      const { result } = await run({
        url: `${HOST}/`,
        init: { headers: { 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': destination } },
        response: twoCookies,
      })
      const cookies = result.headers
        .getSetCookie()
        .filter((cookie) => !cookie.startsWith('atlas-preview='))
      expect(cookies).toEqual([
        'a=1; HttpOnly; Secure; Partitioned; SameSite=None',
        'b=2; Secure; Partitioned; SameSite=None',
      ])
    },
  )

  it.each([
    [
      'a cross-site top-level document',
      { 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'document' },
    ],
    ['a request without sec-fetch headers', undefined],
  ])('forwards Set-Cookie untouched for %s', async (_name, headers) => {
    const { result } = await run({ url: `${HOST}/`, init: { headers }, response: twoCookies })
    const appCookies = result.headers
      .getSetCookie()
      .filter((cookie) => !cookie.startsWith('atlas-preview='))
    expect(appCookies).toEqual(['a=1; SameSite=Lax; HttpOnly', 'b=2'])
  })

  it('leaves non-HTML bodies and content-length alone', async () => {
    const { result } = await run({
      url: `${HOST}/data.json`,
      response: () =>
        new Response('{"a":1}', {
          headers: { 'content-type': 'application/json', 'content-length': '7' },
        }),
    })
    expect(await result.text()).toBe('{"a":1}')
    expect(result.headers.get('content-length')).toBe('7')
  })

  it.each([
    ['asset', '/_next/static/chunks/main-app.js', 'text/javascript', 'console.log(1)'],
    ['page', '/', 'text/html; charset=utf-8', '<html><head></head><body>hi</body></html>'],
  ])('makes every %s response uncacheable', async (_name, path, type, body) => {
    const { result } = await run({
      url: `${HOST}${path}`,
      response: () =>
        new Response(body, {
          headers: {
            'content-type': type,
            'cache-control': 'public, max-age=31536000, immutable',
            etag: '"abc"',
          },
        }),
    })
    expect(result.headers.get('cache-control')).toBe('no-store')
  })
})

describe('html injection', () => {
  const html =
    (body: string, extra: Record<string, string> = {}) =>
    () =>
      new Response(body, {
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'content-length': String(body.length),
          ...extra,
        },
      })

  it('prepends the script to head and drops content-length', async () => {
    const { result } = await run({
      url: `${HOST}/`,
      response: html('<html><head><title>x</title></head><body>hi</body></html>'),
    })
    const text = await result.text()
    expect(text).toContain(`<head><script>${SCRIPT_SOURCE}</script><title>`)
    expect(text.match(/<script>/g)).toHaveLength(1)
    expect(result.headers.get('content-length')).toBeNull()
  })

  it('falls back to body when there is no head element', async () => {
    const { result } = await run({ url: `${HOST}/`, response: html('<body>hi</body>') })
    const text = await result.text()
    expect(text).toContain(`<body><script>${SCRIPT_SOURCE}</script>hi`)
  })

  it('adds the script hash to a restrictive CSP', async () => {
    const { result } = await run({
      url: `${HOST}/`,
      response: html('<head></head>', {
        'content-security-policy': "script-src 'self'; frame-ancestors 'none'",
      }),
    })
    expect(result.headers.get('content-security-policy')).toBe(
      `script-src 'self' ${await scriptHash()}`,
    )
  })
})

describe('native documents', () => {
  const nativeInit: RequestInit = {
    headers: {
      'sec-fetch-dest': 'document',
      'sec-fetch-mode': 'navigate',
      'sec-fetch-site': 'none',
    },
  }
  const page = '<html><head><title>x</title></head><body>hi</body></html>'
  const nativePage =
    (extra: Record<string, string> = {}) =>
    () =>
      new Response(page, {
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'content-length': String(page.length),
          ...extra,
        },
      })

  it('leaves a top-level page body and length untouched', async () => {
    const { result } = await run({ url: `${HOST}/`, init: nativeInit, response: nativePage() })
    expect(await result.text()).toBe(page)
    expect(result.headers.get('content-length')).toBe(String(page.length))
  })

  it('keeps X-Frame-Options and the whole CSP for a top-level page', async () => {
    const csp = "script-src 'self'; frame-ancestors 'none'"
    const { result } = await run({
      url: `${HOST}/`,
      init: nativeInit,
      response: nativePage({ 'x-frame-options': 'DENY', 'content-security-policy': csp }),
    })
    expect(result.headers.get('x-frame-options')).toBe('DENY')
    expect(result.headers.get('content-security-policy')).toBe(csp)
  })

  it('keeps native cookies and only adds the preview marker', async () => {
    const { result } = await run({
      url: `${HOST}/`,
      init: nativeInit,
      response: nativePage({ 'set-cookie': 'sid=1; SameSite=Lax; HttpOnly' }),
    })
    const cookies = result.headers.getSetCookie()
    expect(cookies).toHaveLength(2)
    expect(cookies).toContain('sid=1; SameSite=Lax; HttpOnly')
    expect(cookies.some((cookie) => cookie.startsWith('atlas-preview='))).toBe(true)
  })

  it('serves the starting page without the preview script while waiting', async () => {
    const { result } = await run({
      url: `${HOST}/`,
      init: nativeInit,
      response: () =>
        new Response('<html><body>cf-error-details</body></html>', {
          status: 530,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        }),
      tunnelWait: INSTANT_TUNNEL_WAIT,
    })
    const text = await result.text()
    expect(result.status).toBe(503)
    expect(text).toContain('The preview is starting')
    expect(text).not.toContain(SCRIPT_SOURCE)
  })

  it('still injects the preview script into an iframe page', async () => {
    const { result } = await run({
      url: `${HOST}/`,
      init: { headers: { 'sec-fetch-dest': 'iframe', 'sec-fetch-site': 'cross-site' } },
      response: nativePage({ 'x-frame-options': 'DENY' }),
    })
    expect(await result.text()).toContain(SCRIPT_SOURCE)
    expect(result.headers.get('x-frame-options')).toBeNull()
  })
})

describe('websocket', () => {
  it('passes upgrades through untouched', async () => {
    const upstreamResponse = new Response('upgraded', {
      headers: { 'x-frame-options': 'DENY', 'content-type': 'text/html' },
    })
    const upstream = recorder(() => upstreamResponse)
    const result = await handlePreviewRequest({
      request: new Request(`${HOST}/hmr`, {
        headers: { upgrade: 'websocket', connection: 'Upgrade' },
      }),
      upstream: upstream.upstream,
    })
    expect(result).toBe(upstreamResponse)
    expect(upstream.seen).toHaveLength(1)
  })
})
