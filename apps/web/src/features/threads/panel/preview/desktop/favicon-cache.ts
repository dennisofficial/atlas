import { z } from 'zod'

import { parseWebUrl } from '../../../data/preview-browser/web-url'
import type { PaneStateRecord } from './pane-state'

export const FAVICON_CACHE_KEY = 'atlas:browser-favicons'
export const FAVICON_CACHE_LIMIT = 40
export const FAVICON_CACHE_MAX_LENGTH = 32 * 1024

const cacheSchema = z.array(z.tuple([z.string(), z.string()]))

let held: Map<string, string> | undefined

const originOf = (url: string): string | undefined => parseWebUrl(url)?.origin

const readStored = (): Map<string, string> => {
  try {
    const raw = window.localStorage.getItem(FAVICON_CACHE_KEY)
    const parsed = cacheSchema.safeParse(JSON.parse(raw ?? '[]'))
    return new Map(parsed.success ? parsed.data : [])
  } catch {
    return new Map()
  }
}

const cacheOf = (): Map<string, string> => {
  held ??= readStored()
  return held
}

export function rememberFavicon(args: { url: string; favicon?: string | null | undefined }): void {
  const { url, favicon } = args
  const origin = originOf(url)
  if (origin === undefined || !favicon || favicon.length > FAVICON_CACHE_MAX_LENGTH) return
  const cache = cacheOf()
  if (cache.get(origin) === favicon) return
  cache.delete(origin)
  cache.set(origin, favicon)
  held = new Map([...cache].slice(-FAVICON_CACHE_LIMIT))
  try {
    window.localStorage.setItem(FAVICON_CACHE_KEY, JSON.stringify([...held]))
  } catch {}
}

export function faviconOf(args: {
  url: string
  native: Pick<PaneStateRecord, 'url' | 'favicon'> | undefined
}): string | undefined {
  const { url, native } = args
  const origin = originOf(url)
  if (origin === undefined) return undefined
  if (native?.favicon && originOf(native.url) === origin) return native.favicon
  return cacheOf().get(origin)
}

export function resetFaviconCache(): void {
  held = undefined
}
