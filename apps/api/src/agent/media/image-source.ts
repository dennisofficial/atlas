export type ImageSourceReader = {
  read(args: { url: string; signal: AbortSignal }): Promise<Uint8Array | null>
}

const MAX_REDIRECTS = 3

const BASE64 = /^data:([^;,]*)(;base64)?,/i

const decodedLengthOf = (payload: string, base64: boolean): number => {
  if (!base64) return payload.length
  const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0
  return Math.floor((payload.length * 3) / 4) - padding
}

const dataImageOf = async (args: {
  url: string
  limitBytes: number
}): Promise<Uint8Array | null> => {
  const match = BASE64.exec(args.url)
  const mediaType = match?.[1]?.trim().toLowerCase() ?? ''
  if (!mediaType.startsWith('image/')) return null
  const payload = args.url.slice(match?.[0].length ?? 0)
  const base64 = match?.[2] !== undefined
  if (decodedLengthOf(payload, base64) > args.limitBytes) return null
  const bytes = base64
    ? new Uint8Array(Buffer.from(payload, 'base64'))
    : new Uint8Array(Buffer.from(decodeURIComponent(payload), 'utf8'))
  return bytes.byteLength > args.limitBytes ? null : bytes
}

const redirectTargetOf = (args: { response: Response; url: string }): string | null => {
  const location = args.response.headers.get('location')
  if (location === null) return null
  try {
    const next = new URL(location, args.url)
    return next.protocol === 'http:' || next.protocol === 'https:' ? next.href : null
  } catch {
    return null
  }
}

const bodyOf = async (args: {
  response: Response
  limitBytes: number
  signal: AbortSignal
}): Promise<Uint8Array | null> => {
  const declared = Number(args.response.headers.get('content-length') ?? '')
  if (Number.isFinite(declared) && declared > args.limitBytes) return null
  const reader = args.response.body?.getReader()
  if (reader === undefined) return null
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    if (args.signal.aborted) {
      await reader.cancel()
      return null
    }
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > args.limitBytes) {
      await reader.cancel()
      return null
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

const remoteImageOf = async (args: {
  url: string
  limitBytes: number
  signal: AbortSignal
  fetch: typeof fetch
}): Promise<Uint8Array | null> => {
  let url = args.url
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    const response = await args.fetch(url, {
      redirect: 'manual',
      credentials: 'omit',
      cache: 'no-store',
      signal: args.signal,
    })
    if (response.status >= 300 && response.status < 400) {
      const next = redirectTargetOf({ response, url })
      if (next === null) return null
      url = next
      continue
    }
    if (!response.ok) return null
    const mediaType = response.headers.get('content-type')?.toLowerCase() ?? ''
    if (!mediaType.startsWith('image/')) return null
    return await bodyOf({ response, limitBytes: args.limitBytes, signal: args.signal })
  }
  return null
}

export const imageSourceReaderOf = (args: {
  limitBytes: number
  fetch?: typeof fetch | undefined
}): ImageSourceReader => {
  const doFetch = args.fetch ?? fetch
  return {
    async read({ url, signal }) {
      if (url.startsWith('data:')) return await dataImageOf({ url, limitBytes: args.limitBytes })
      const protocol = (() => {
        try {
          return new URL(url).protocol
        } catch {
          return ''
        }
      })()
      if (protocol !== 'http:' && protocol !== 'https:') return null
      try {
        return await remoteImageOf({
          url,
          limitBytes: args.limitBytes,
          signal,
          fetch: doFetch,
        })
      } catch {
        return null
      }
    },
  }
}
