const FAVICON_TIMEOUT_MS = 10_000
const FAVICON_MAX_BYTES = 256 * 1024
const INLINE_FAVICON = /^data:image\//i
const UNTYPED = new Set(['', 'application/octet-stream', 'binary/octet-stream'])

const attempts = new WeakMap()

function originOf(url) {
  try {
    return new URL(url).origin
  } catch {
    return undefined
  }
}

function imageTypeOf(response) {
  const type = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
  if (UNTYPED.has(type)) return 'image/x-icon'
  return type.startsWith('image/') ? type : undefined
}

async function bytesOf(response) {
  const chunks = []
  let size = 0
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength
    if (size > FAVICON_MAX_BYTES) return undefined
    chunks.push(chunk)
  }
  return size === 0 ? undefined : Buffer.concat(chunks)
}

async function readFavicon({ session, url, signal }) {
  if (INLINE_FAVICON.test(url)) return url.length <= FAVICON_MAX_BYTES ? url : undefined
  if (!/^https?:/i.test(url)) return undefined
  try {
    const response = await session.fetch(url, { credentials: 'include', signal })
    const type = response.ok ? imageTypeOf(response) : undefined
    const bytes = type === undefined ? undefined : await bytesOf(response)
    if (bytes !== undefined) return `data:${type};base64,${bytes.toString('base64')}`
    await response.body?.cancel().catch(() => undefined)
    return undefined
  } catch {
    return undefined
  }
}

async function firstFaviconOf({ session, urls, signal }) {
  for (const url of urls) {
    const favicon = await readFavicon({ session, url, signal })
    if (favicon !== undefined || signal.aborted) return favicon
  }
  return undefined
}

export function stopFavicon(entry) {
  attempts.get(entry)?.abort()
}

export function dropForeignFavicon({ entry, url }) {
  stopFavicon(entry)
  const origin = originOf(url)
  if (entry.faviconOrigin === origin) return
  entry.faviconOrigin = origin
  entry.favicon = undefined
}

export async function loadFavicon({ entry, urls, publish }) {
  stopFavicon(entry)
  const attempt = new AbortController()
  attempts.set(entry, attempt)
  const { webContents } = entry.pane.view
  const signal = AbortSignal.any([attempt.signal, AbortSignal.timeout(FAVICON_TIMEOUT_MS)])
  const favicon = await firstFaviconOf({ session: webContents.session, urls, signal })
  if (attempt.signal.aborted || entry.favicon === favicon) return
  entry.favicon = favicon
  publish(entry)
}
