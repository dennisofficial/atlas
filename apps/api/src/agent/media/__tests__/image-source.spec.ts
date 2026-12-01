import { describe, expect, it } from 'bun:test'

import { imageSourceReaderOf } from '../image-source'

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)
const LIMIT = 1024

const readerOf = (handler: (url: string) => Response | Promise<Response>) =>
  imageSourceReaderOf({
    limitBytes: LIMIT,
    fetch: (async (url: string) => await handler(String(url))) as unknown as typeof fetch,
  })

const signal = new AbortController().signal

const imageResponse = (body: Uint8Array) =>
  new Response(body, { headers: { 'content-type': 'image/png' } })

describe('imageSourceReaderOf', () => {
  it('decodes a data image under the byte limit', async () => {
    const read = imageSourceReaderOf({ limitBytes: LIMIT })
    const bytes = await read.read({
      url: `data:image/png;base64,${PNG.toString('base64')}`,
      signal,
    })

    expect(bytes?.byteLength).toBe(PNG.byteLength)
  })

  it('refuses a data image over the byte limit before it allocates it', async () => {
    const read = imageSourceReaderOf({ limitBytes: 8 })
    const bytes = await read.read({
      url: `data:image/png;base64,${PNG.toString('base64')}`,
      signal,
    })

    expect(bytes).toBeNull()
  })

  it('reads a remote image under the byte limit', async () => {
    const reader = readerOf(() => imageResponse(PNG))
    const bytes = await reader.read({ url: 'https://example.test/a.png', signal })
    expect(bytes?.byteLength).toBe(PNG.byteLength)
  })

  it('refuses a streamed body that runs past the byte limit', async () => {
    const reader = readerOf(() => imageResponse(new Uint8Array(LIMIT + 1)))
    expect(await reader.read({ url: 'https://example.test/a.png', signal })).toBeNull()
  })

  it('refuses a declared length over the byte limit without reading the body', async () => {
    const reader = readerOf(
      () =>
        new Response(null, {
          headers: { 'content-type': 'image/png', 'content-length': String(LIMIT + 1) },
        }),
    )
    expect(await reader.read({ url: 'https://example.test/a.png', signal })).toBeNull()
  })

  it('follows a bounded number of redirects and refuses the next one', async () => {
    const seen: string[] = []
    const reader = readerOf((url) => {
      seen.push(url)
      return new Response(null, { status: 302, headers: { location: `/hop-${seen.length}.png` } })
    })

    expect(await reader.read({ url: 'https://example.test/a.png', signal })).toBeNull()
    expect(seen).toHaveLength(4)
  })

  it('refuses a response that is not an image and never forwards credentials', async () => {
    let seenInit: RequestInit | undefined
    const read = imageSourceReaderOf({
      limitBytes: LIMIT,
      fetch: (async (_url: string, init?: RequestInit) => {
        seenInit = init
        return new Response('{"a":1}', { headers: { 'content-type': 'application/json' } })
      }) as unknown as typeof fetch,
    })

    expect(await read.read({ url: 'https://example.test/a.json', signal })).toBeNull()
    expect(seenInit?.credentials).toBe('omit')
    expect(seenInit?.redirect).toBe('manual')
  })

  it('never reads a scheme other than http, https or data', async () => {
    const reader = readerOf(() => {
      throw new Error('this reader must not be called')
    })
    expect(await reader.read({ url: 'file:///atlas/a.png', signal })).toBeNull()
    expect(await reader.read({ url: 'ftp://example.test/a.png', signal })).toBeNull()
  })
})
