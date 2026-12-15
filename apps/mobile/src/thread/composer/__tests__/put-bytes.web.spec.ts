import { describe, expect, it } from 'bun:test'

import { readRangeOf } from '../put-bytes.web'

const blobOf = (bytes: number[]): Blob => new Blob([new Uint8Array(bytes)])

const bytesOf = async (part: unknown): Promise<number[]> =>
  Array.from(new Uint8Array(await (part as Blob).arrayBuffer()))

describe('readRangeOf', () => {
  it('slices the exclusive end range out of the picked blob', async () => {
    const read = await readRangeOf({ uri: 'file:///picked.bin', blob: blobOf([0, 1, 2, 3, 4, 5]) })

    expect(await bytesOf(await read({ start: 1, end: 4 }))).toEqual([1, 2, 3])
  })

  it('slices the end of the blob without overrunning it', async () => {
    const read = await readRangeOf({ uri: 'file:///picked.bin', blob: blobOf([0, 1, 2]) })

    expect(await bytesOf(await read({ start: 1, end: 3 }))).toEqual([1, 2])
  })

  it('reads every range from one blob without re-reading the file', async () => {
    const blob = blobOf([0, 1, 2, 3])
    const original = globalThis.fetch
    let fetches = 0
    globalThis.fetch = (async () => {
      fetches += 1
      return new Response(blob)
    }) as unknown as typeof fetch
    try {
      const read = await readRangeOf({ uri: 'file:///picked.bin' })
      await read({ start: 0, end: 2 })
      await read({ start: 2, end: 4 })
    } finally {
      globalThis.fetch = original
    }

    expect(fetches).toBe(1)
  })
})
