import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { fetchToFile } from '../fetch-to-file'

const HEAD = 'first half, '
const TAIL = 'second half'
const SIZE = HEAD.length + TAIL.length

describe('fetchToFile', () => {
  let root = ''
  let server: ReturnType<typeof Bun.serve>
  let finishes = new Map<string, () => void>()

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'atlas-fetch-to-file-'))
    finishes = new Map()
    server = Bun.serve({
      port: 0,
      fetch: (request) =>
        new Response(
          new ReadableStream({
            start: (controller) => {
              controller.enqueue(new TextEncoder().encode(HEAD))
              finishes.set(new URL(request.url).pathname, () => {
                controller.enqueue(new TextEncoder().encode(TAIL))
                controller.close()
              })
            },
          }),
        ),
    })
  })

  afterEach(async () => {
    await server.stop(true)
    await rm(root, { recursive: true, force: true })
  })

  const bothRequested = async (): Promise<void> => {
    while (finishes.size < 2) await Bun.sleep(1)
  }

  it('lands the file when an overlapping fetch of the same path is cancelled', async () => {
    const path = join(root, 'a.bin')
    const opOf = (name: string) => ({
      op: 'fetchToFile' as const,
      url: `http://127.0.0.1:${server.port}/${name}`,
      path,
      size: SIZE,
    })
    const cancelled = new AbortController()

    const first = fetchToFile({ op: opOf('first'), signal: cancelled.signal })
    const second = fetchToFile({ op: opOf('second'), signal: new AbortController().signal })
    await bothRequested()
    cancelled.abort()
    await expect(first).rejects.toThrow()
    finishes.get('/second')?.()
    await second

    expect(await Bun.file(path).text()).toBe(`${HEAD}${TAIL}`)
    expect(await readdir(root)).toEqual(['a.bin'])
  })
})
