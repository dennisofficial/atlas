import { editCsp } from './csp'
import { rewriteSetCookie } from './cookies'

const NO_STORE = 'no-store'

export function rewriteResponseHeaders(args: {
  headers: Headers
  scriptHash: string | null
  dropContentLength: boolean
  partitionCookies: boolean
  allowFraming: boolean
}): Headers {
  const { headers, scriptHash, dropContentLength, partitionCookies, allowFraming } = args
  const next = new Headers(headers)
  if (!allowFraming) {
    next.set('cache-control', NO_STORE)
    return next
  }
  const cookies = headers.getSetCookie()
  next.delete('x-frame-options')
  next.delete('set-cookie')
  for (const cookie of cookies) {
    next.append('set-cookie', partitionCookies ? rewriteSetCookie(cookie) : cookie)
  }
  const csp = headers.get('content-security-policy')
  if (csp !== null) {
    const edited = editCsp({ header: csp, scriptHash })
    if (edited === null) next.delete('content-security-policy')
    else next.set('content-security-policy', edited)
  }
  if (dropContentLength) next.delete('content-length')
  next.set('cache-control', NO_STORE)
  return next
}
