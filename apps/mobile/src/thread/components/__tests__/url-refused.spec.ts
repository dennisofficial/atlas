import { afterEach, describe, expect, it } from 'bun:test'

import { isUrlRefused } from '../url-refused'

let server: ReturnType<typeof Bun.serve> | undefined

afterEach(async () => {
  await server?.stop(true)
  server = undefined
})

const serve = (status: number) => {
  const ranges: (string | null)[] = []
  server = Bun.serve({
    port: 0,
    fetch: (request) => {
      ranges.push(request.headers.get('range'))
      return new Response('x', { status })
    },
  })
  return { url: server.url.href, ranges }
}

describe('isUrlRefused', () => {
  it('asks for one byte and accepts a url that still answers', async () => {
    const { url, ranges } = serve(206)
    expect(await isUrlRefused(url)).toBe(false)
    expect(ranges).toEqual(['bytes=0-0'])
  })

  it('reports a url whose signature expired', async () => {
    expect(await isUrlRefused(serve(403).url)).toBe(true)
  })

  it('does not call a lost connection a refusal', async () => {
    const { url } = serve(206)
    await server?.stop(true)
    expect(await isUrlRefused(url)).toBe(false)
  })
})
