import { SsrfRejectedError } from '../mcp-oauth/ssrf'
import type { OAuthFetch } from '../mcp-oauth/types'
import { MAX_ICON_BYTES } from './icon-files'

const MAX_REDIRECTS = 2

export enum EIconFetch {
  Fetched = 'fetched',
  Rejected = 'rejected',
  Transient = 'transient',
}

export type IconFetchResult =
  | { kind: EIconFetch.Fetched; bytes: Uint8Array }
  | { kind: EIconFetch.Rejected }
  | { kind: EIconFetch.Transient }

const REJECTED: IconFetchResult = { kind: EIconFetch.Rejected }

const TRANSIENT: IconFetchResult = { kind: EIconFetch.Transient }

const readCapped = async (response: Response): Promise<Uint8Array | undefined> => {
  const declared = Number(response.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > MAX_ICON_BYTES) return undefined
  const reader = response.body?.getReader()
  if (reader === undefined) return undefined
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > MAX_ICON_BYTES) {
      await reader.cancel()
      return undefined
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes
}

const nextHopOf = (args: { response: Response; current: string }): string | undefined => {
  const location = args.response.headers.get('location')
  if (location === null) return undefined
  try {
    const target = new URL(location, args.current)
    return target.origin === new URL(args.current).origin ? target.href : undefined
  } catch {
    return undefined
  }
}

const isRedirect = (status: number): boolean => status >= 300 && status < 400

export const fetchIconBytes = async (args: {
  url: string
  fetch: OAuthFetch
}): Promise<IconFetchResult> => {
  let current = args.url
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const response = await args.fetch(current, {
        method: 'GET',
        headers: { accept: 'image/png,image/jpeg,image/webp,image/svg+xml,image/*;q=0.5' },
        credentials: 'omit',
      })
      if (isRedirect(response.status)) {
        await response.body?.cancel()
        const next = nextHopOf({ response, current })
        if (next === undefined) return REJECTED
        current = next
        continue
      }
      if (response.status >= 500) {
        await response.body?.cancel()
        return TRANSIENT
      }
      if (!response.ok) {
        await response.body?.cancel()
        return REJECTED
      }
      const bytes = await readCapped(response)
      return bytes === undefined ? REJECTED : { kind: EIconFetch.Fetched, bytes }
    }
    return REJECTED
  } catch (error) {
    return error instanceof SsrfRejectedError ? REJECTED : TRANSIENT
  }
}
