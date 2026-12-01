import { describe, expect, it } from 'bun:test'

import { handlePreviewRequest } from '../worker'

const PREVIEW = '3000-abcdefghij.byatlas.dev'
const PROVIDER = 'https://accounts.google.com/o/oauth2/v2/auth'
const CALLBACK = 'https://callback.byatlas.dev'
const PREVIEW_COOKIE = `atlas-preview=${PREVIEW}; Domain=byatlas.dev; Path=/; Secure; HttpOnly; SameSite=None`
const CONSUMED_COOKIE =
  'atlas-preview=; Domain=byatlas.dev; Path=/; Secure; HttpOnly; SameSite=None; Max-Age=0'

async function run(args: { url: string; init?: RequestInit; response?: () => Response }) {
  const seen: Request[] = []
  const result = await handlePreviewRequest({
    request: new Request(args.url, args.init),
    upstream: async (request) => {
      seen.push(request)
      return args.response?.() ?? new Response('upstream')
    },
  })
  return { result, seen }
}

const html = () =>
  new Response('<html><head></head></html>', { headers: { 'content-type': 'text/html' } })

describe('preview cookie', () => {
  it('marks the browser with the preview a top-level page came from', async () => {
    const { result } = await run({ url: `https://${PREVIEW}/login`, response: html })
    expect(result.headers.getSetCookie()).toContain(PREVIEW_COOKIE)
  })

  it('marks a top-level navigation that redirects straight to the provider', async () => {
    const { result } = await run({
      url: `https://${PREVIEW}/login`,
      init: { headers: { 'sec-fetch-dest': 'document' } },
      response: () =>
        new Response(null, {
          status: 302,
          headers: { location: 'https://accounts.google.com/o/oauth2/v2/auth' },
        }),
    })
    expect(result.headers.getSetCookie()).toContain(PREVIEW_COOKIE)
  })

  it('marks a framed navigation with a partitioned cookie', async () => {
    const { result } = await run({
      url: `https://${PREVIEW}/api/auth/signin/google`,
      init: { headers: { 'sec-fetch-dest': 'iframe', 'sec-fetch-site': 'cross-site' } },
      response: () => new Response(null, { status: 302, headers: { location: PROVIDER } }),
    })
    expect(result.headers.getSetCookie()).toContain(`${PREVIEW_COOKIE}; Partitioned`)
  })

  it('keeps it out of framed subresources and non-HTML responses', async () => {
    const framed = await run({
      url: `https://${PREVIEW}/api/session`,
      init: { headers: { 'sec-fetch-dest': 'empty' } },
      response: html,
    })
    const json = await run({
      url: `https://${PREVIEW}/api`,
      response: () => new Response('{}', { headers: { 'content-type': 'application/json' } }),
    })
    expect(framed.result.headers.getSetCookie()).toEqual([])
    expect(json.result.headers.getSetCookie()).toEqual([])
  })

  it('marks a framed page only when it is a document', async () => {
    const { result } = await run({
      url: `https://${PREVIEW}/app`,
      init: { headers: { 'sec-fetch-dest': 'iframe' } },
      response: html,
    })
    expect(result.headers.getSetCookie()).toEqual([`${PREVIEW_COOKIE}; Partitioned`])
  })

  it('leaves the app cookies untouched beside it', async () => {
    const { result } = await run({
      url: `https://${PREVIEW}/`,
      response: () => {
        const response = html()
        response.headers.append('set-cookie', 'sid=1')
        return response
      },
    })
    expect(result.headers.getSetCookie()).toEqual(['sid=1', PREVIEW_COOKIE])
  })
})

describe('callback host', () => {
  it('follows the configured domain for its own host, cookie and gate', async () => {
    const domain = 'preview.example.dev'
    const preview = '3000-abcdefghij.preview.example.dev'
    const marked = await handlePreviewRequest({
      request: new Request(`https://${preview}/login`, {
        headers: { 'sec-fetch-dest': 'document' },
      }),
      upstream: async () => html(),
      domain,
    })
    const callback = await handlePreviewRequest({
      request: new Request(`https://callback.${domain}/cb?code=c`, {
        headers: { cookie: `atlas-preview=${preview}` },
      }),
      upstream: async () => new Response('upstream'),
      domain,
    })
    expect(marked.headers.getSetCookie()).toEqual([
      `atlas-preview=${preview}; Domain=${domain}; Path=/; Secure; HttpOnly; SameSite=None`,
    ])
    expect(callback.status).toBe(307)
    expect(callback.headers.get('location')).toBe(`https://${preview}/cb?code=c`)
  })

  it('sends the callback to the marked preview with path and query intact', async () => {
    const { result, seen } = await run({
      url: `${CALLBACK}/api/auth/callback/google?code=c&state=s%2F1`,
      init: { headers: { cookie: `other=1; atlas-preview=${PREVIEW}` } },
    })
    expect(result.status).toBe(307)
    expect(result.headers.get('location')).toBe(
      `https://${PREVIEW}/api/auth/callback/google?code=c&state=s%2F1`,
    )
    expect(result.headers.get('cache-control')).toBe('no-store')
    expect(result.headers.getSetCookie()).toEqual([CONSUMED_COOKIE])
    expect(seen).toHaveLength(0)
  })

  it('keeps a form_post callback a POST', async () => {
    const { result } = await run({
      url: `${CALLBACK}/auth/apple`,
      init: { method: 'POST', body: 'code=c', headers: { cookie: `atlas-preview=${PREVIEW}` } },
    })
    expect(result.status).toBe(307)
    expect(result.headers.get('location')).toBe(`https://${PREVIEW}/auth/apple`)
  })

  it('marks the system browser for the Mac app on start and forwards to the provider', async () => {
    const google = `https://accounts.google.com/auth?redirect_uri=${encodeURIComponent(`${CALLBACK}/cb`)}&state=s`
    const { result } = await run({
      url: `${CALLBACK}/__atlas/start?to=${encodeURIComponent(google)}`,
    })
    expect(result.status).toBe(302)
    expect(result.headers.get('location')).toBe(google)
    expect(result.headers.getSetCookie()).toEqual([
      'atlas-preview=desktop; Domain=byatlas.dev; Path=/; Secure; HttpOnly; SameSite=None; Max-Age=600',
    ])
  })

  it.each([
    ['https://evil.com/'],
    ['https://accounts.google.com/auth?redirect_uri=https%3A%2F%2Fevil.com%2Fcb'],
    ['javascript:alert(1)'],
  ])('refuses a start that does not return to the callback host %p', async (to) => {
    const { result } = await run({ url: `${CALLBACK}/__atlas/start?to=${encodeURIComponent(to)}` })
    expect(result.status).toBe(400)
    expect(result.headers.get('location')).toBeNull()
    expect(result.headers.getSetCookie()).toEqual([])
  })

  it('hands a Mac app sign-in back through the atlas deep link', async () => {
    const { result, seen } = await run({
      url: `${CALLBACK}/api/auth/callback/google?code=c&state=%22%3C%2Fscript%3E`,
      init: { headers: { cookie: 'atlas-preview=desktop' } },
    })
    const page = await result.text()
    expect(result.status).toBe(200)
    expect(result.headers.get('cache-control')).toBe('no-store')
    expect(page).toContain(
      'href="atlas://preview-callback/api/auth/callback/google?code=c&amp;state=%22%3C%2Fscript%3E"',
    )
    expect(page).toContain(
      'window.location.href = "atlas://preview-callback/api/auth/callback/google?code=c&state=%22%3C%2Fscript%3E"',
    )
    expect(page).toContain('Choose Open Atlas in your browser to finish signing in.')
    expect(page).not.toContain('window.close()')
    expect(result.headers.getSetCookie()).toEqual([CONSUMED_COOKIE])
    expect(seen).toHaveLength(0)
  })

  it('refuses a posted callback for the Mac app', async () => {
    const { result } = await run({
      url: `${CALLBACK}/auth/apple`,
      init: { method: 'POST', body: 'code=c', headers: { cookie: 'atlas-preview=desktop' } },
    })
    expect(result.status).toBe(400)
  })

  it.each([
    [''],
    ['atlas-preview=evil.com'],
    ['atlas-preview=3000-abcdefghij.byatlas.dev.evil.com'],
    ['atlas-preview=callback.byatlas.dev'],
  ])('refuses without a valid preview cookie %p', async (cookie) => {
    const { result, seen } = await run({
      url: `${CALLBACK}/cb?code=c`,
      init: { headers: { cookie } },
    })
    expect(result.status).toBe(400)
    expect(result.headers.get('location')).toBeNull()
    expect(await result.text()).toContain('Open the preview in this browser')
    expect(seen).toHaveLength(0)
  })
})
