import { parseWebUrl } from '@/features/threads/data/preview-browser/web-url'

export enum EAddressInput {
  Empty = 'empty',
  Navigable = 'navigable',
  Search = 'search',
  Blocked = 'blocked',
}

const CONTROL = /[\u0000-\u001f\u007f]/
const ABSOLUTE = /^([a-z][a-z\d+.-]*):\/\//i
const HOST_WITH_PORT = /^([a-z][a-z\d+.-]*):(\d+)(?:[/?#]|$)/i
const CREDENTIALS = /^[a-z][a-z\d+.-]*:\/\/[^/?#]*@/i
const HOST_LIKE = /^[a-z\d-]+(\.[a-z\d-]+)+(:\d{1,5})?([/?#].*)?$/i
const LOCAL = /^(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d{1,5})?([/?#].*)?$/i
const PORT_LIKE = /^:?\d{1,5}([/?#].*)?$/
const SCHEME_WITH_SLASHES = /^[a-z][a-z\d+.-]*:\/\//i
const NON_WEB_SCHEME = /^(javascript|data|vbscript|file|mailto|chrome|about|blob|ftp|ws|wss):/i

export const GOOGLE_SEARCH = 'https://www.google.com/search?q='

export function searchUrlOf(query: string): string {
  return `${GOOGLE_SEARCH}${encodeURIComponent(query.trim())}`
}

export function classifyAddressInput(input: string): EAddressInput {
  const text = input.trim()
  if (text === '') return EAddressInput.Empty
  if (CONTROL.test(text)) return EAddressInput.Blocked
  if (CREDENTIALS.test(text)) return EAddressInput.Blocked
  if (text.startsWith('//')) return EAddressInput.Blocked
  if (/\s/.test(text)) {
    return SCHEME_WITH_SLASHES.test(text) || NON_WEB_SCHEME.test(text)
      ? EAddressInput.Blocked
      : EAddressInput.Search
  }
  const absolute = ABSOLUTE.exec(text)
  if (absolute !== null) {
    const scheme = (absolute[1] ?? '').toLowerCase()
    if (scheme !== 'http' && scheme !== 'https') return EAddressInput.Blocked
    return parseWebUrl(text) === null ? EAddressInput.Blocked : EAddressInput.Navigable
  }
  if (text.startsWith('/')) return EAddressInput.Navigable
  if (PORT_LIKE.test(text)) return EAddressInput.Navigable
  if (LOCAL.test(text)) return EAddressInput.Navigable
  if (HOST_LIKE.test(text)) return EAddressInput.Navigable
  if (HOST_WITH_PORT.test(text)) return EAddressInput.Navigable
  if (/^[a-z][a-z\d+.-]*:/i.test(text)) return EAddressInput.Blocked
  return EAddressInput.Search
}

export function bookmarkableUrlOf(address: string): string | null {
  return parseWebUrl(address)?.toString() ?? null
}

export function urlKeyOf(value: string): string {
  const url = parseWebUrl(value)
  if (url === null) return value.trim()
  if (!url.hash.startsWith('#/')) url.hash = ''
  return url.toString()
}
