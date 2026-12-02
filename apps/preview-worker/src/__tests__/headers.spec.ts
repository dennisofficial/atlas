import { describe, expect, it } from 'bun:test'

import { rewriteResponseHeaders } from '../headers'

const source = () => {
  const headers = new Headers({
    'content-type': 'text/html; charset=utf-8',
    'content-length': '42',
    'cache-control': 'public, max-age=60',
    'x-frame-options': 'DENY',
    'content-security-policy': "script-src 'self'; frame-ancestors 'none'",
  })
  headers.append('set-cookie', 'sid=1; SameSite=Lax; HttpOnly')
  return headers
}

describe('rewriteResponseHeaders', () => {
  it('keeps framing headers, length and cookies when framing is not allowed', () => {
    const result = rewriteResponseHeaders({
      headers: source(),
      scriptHash: "'sha256-abc='",
      dropContentLength: true,
      partitionCookies: true,
      allowFraming: false,
    })
    expect(result.get('x-frame-options')).toBe('DENY')
    expect(result.get('content-security-policy')).toBe("script-src 'self'; frame-ancestors 'none'")
    expect(result.get('content-length')).toBe('42')
    expect(result.getSetCookie()).toEqual(['sid=1; SameSite=Lax; HttpOnly'])
    expect(result.get('cache-control')).toBe('no-store')
  })

  it('drops framing headers and rewrites cookies when framing is allowed', () => {
    const result = rewriteResponseHeaders({
      headers: source(),
      scriptHash: "'sha256-abc='",
      dropContentLength: true,
      partitionCookies: true,
      allowFraming: true,
    })
    expect(result.get('x-frame-options')).toBeNull()
    expect(result.get('content-security-policy')).toBe("script-src 'self' 'sha256-abc='")
    expect(result.get('content-length')).toBeNull()
    expect(result.getSetCookie()).toEqual(['sid=1; HttpOnly; Secure; Partitioned; SameSite=None'])
  })
})
