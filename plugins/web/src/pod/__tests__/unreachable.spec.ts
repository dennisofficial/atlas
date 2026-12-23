import { afterEach, describe, expect, it, spyOn } from 'bun:test'

import { EPageFormat, fetchPage } from '../fetch-page'
import { jinaReaderOf } from '../read/jina-reader'
import { jinaSearchOf } from '../search/jina'

const THROWS = [
  { label: 'an Error', thrown: new TypeError('boom'), detail: 'boom' },
  { label: 'an object with a message', thrown: { message: 'boom' }, detail: '[object Object]' },
]

const PAGE = { url: 'https://example.com/doc', format: EPageFormat.Markdown }

const failingWith = (thrown: unknown): typeof fetch =>
  (async () => {
    throw thrown
  }) as unknown as typeof fetch

let restore: () => void = () => undefined

afterEach(() => {
  restore()
  restore = () => undefined
})

describe.each(THROWS)('a fetch that throws $label', ({ thrown, detail }) => {
  const signal = new AbortController().signal

  it('fails the direct read with the host and the detail', async () => {
    const spy = spyOn(globalThis, 'fetch').mockImplementation(failingWith(thrown))
    restore = () => spy.mockRestore()

    expect(await fetchPage({ ...PAGE, signal })).toEqual({
      ok: false,
      reason: `could not reach example.com: ${detail}`,
    })
  })

  it('makes the Jina reader unavailable with the detail', async () => {
    const reader = jinaReaderOf({ key: 'jina-key', fetcher: failingWith(thrown) })

    expect(await reader.read({ ...PAGE, signal })).toEqual({
      kind: 'unavailable',
      reason: `could not reach Jina reader: ${detail}`,
    })
  })

  it('fails the Jina search with the detail', async () => {
    const port = jinaSearchOf({ key: 'jina-key', fetcher: failingWith(thrown) })

    const outcome = await port.search({
      query: 'atlas agent',
      count: 5,
      signal,
      site: undefined,
      fresh: undefined,
      gl: undefined,
    })

    expect(outcome).toEqual({ ok: false, reason: `could not reach Jina search: ${detail}` })
  })
})
