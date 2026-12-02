import { describe, expect, it } from 'bun:test'

import { SCRIPT_SOURCE } from '../script'
import { previewUnavailablePage } from '../unavailable-page'
import { HOST, INSTANT_TUNNEL_WAIT, run } from './worker-harness'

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

  it('returns the unavailable fallback unchanged without injecting the bridge', async () => {
    const url = `${HOST}/`
    const { result } = await run({
      url,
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
    expect(text).toBe(await previewUnavailablePage({ url }).text())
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
