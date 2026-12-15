import { describe, expect, it } from 'bun:test'

import { rangeReaderOf, type SeekableFile } from '../range-reader'

const bytesOf = (bytes: number[]): Uint8Array => new Uint8Array(bytes)

const fakeFileOf = (bytes: Uint8Array, log: string[], chunkSize?: number): (() => SeekableFile) => {
  return () => {
    let cursor = 0
    log.push('open')
    return {
      get offset(): number | null {
        return cursor
      },
      set offset(next: number | null) {
        cursor = next ?? 0
        log.push(`offset:${cursor}`)
      },
      readBytes: async (length) => {
        const take = chunkSize === undefined ? length : Math.min(length, chunkSize)
        log.push(`read:${take}`)
        const part = bytes.slice(cursor, cursor + take)
        cursor += part.byteLength
        return part
      },
      close: () => {
        log.push('close')
      },
    }
  }
}

describe('rangeReaderOf', () => {
  it('reads the exclusive end range from the offset', async () => {
    const log: string[] = []
    const read = rangeReaderOf(fakeFileOf(bytesOf([0, 1, 2, 3, 4, 5, 6, 7]), log))

    expect(Array.from((await read({ start: 2, end: 5 })) as Uint8Array)).toEqual([2, 3, 4])
    expect(log).toEqual(['open', 'offset:2', 'read:3', 'close'])
  })

  it('reads a part that ends at the file size', async () => {
    const log: string[] = []
    const read = rangeReaderOf(fakeFileOf(bytesOf([0, 1, 2, 3]), log))

    expect(Array.from((await read({ start: 0, end: 4 })) as Uint8Array)).toEqual([0, 1, 2, 3])
  })

  it('keeps reading until the part is full when the handle returns less', async () => {
    const log: string[] = []
    const read = rangeReaderOf(fakeFileOf(bytesOf([0, 1, 2, 3, 4, 5]), log, 2))

    expect(Array.from((await read({ start: 0, end: 6 })) as Uint8Array)).toEqual([0, 1, 2, 3, 4, 5])
    expect(log).toEqual(['open', 'offset:0', 'read:2', 'read:2', 'read:2', 'close'])
  })

  it('returns the bytes it got when the file ends early', async () => {
    const log: string[] = []
    const read = rangeReaderOf(fakeFileOf(bytesOf([0, 1]), log))

    expect(Array.from((await read({ start: 0, end: 4 })) as Uint8Array)).toEqual([0, 1])
  })

  it('closes the file when a read throws', async () => {
    const log: string[] = []
    const read = rangeReaderOf(() => ({
      offset: null,
      readBytes: async () => {
        log.push('read')
        throw new Error('the read failed')
      },
      close: () => {
        log.push('close')
      },
    }))

    await expect(read({ start: 0, end: 4 })).rejects.toThrow('the read failed')
    expect(log).toEqual(['read', 'close'])
  })

  it('opens a fresh file for every range', async () => {
    const log: string[] = []
    const read = rangeReaderOf(fakeFileOf(bytesOf([0, 1, 2, 3]), log))

    await read({ start: 0, end: 2 })
    await read({ start: 2, end: 4 })

    expect(log.filter((entry) => entry === 'open')).toHaveLength(2)
    expect(log.filter((entry) => entry === 'close')).toHaveLength(2)
  })
})
