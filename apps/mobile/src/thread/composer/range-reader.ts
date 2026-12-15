export type ByteRange = { start: number; end: number }

export type SeekableFile = {
  offset: number | null
  readBytes: (length: number) => Promise<Uint8Array>
  close: () => void
}

export type RangeReader = (range: ByteRange) => Promise<Uint8Array | Blob>

export const rangeReaderOf =
  (open: () => SeekableFile): RangeReader =>
  async ({ start, end }) => {
    const file = open()
    try {
      file.offset = start
      const wanted = end - start
      const bytes = new Uint8Array(Math.max(0, wanted))
      let filled = 0
      while (filled < wanted) {
        const chunk = await file.readBytes(wanted - filled)
        if (chunk.byteLength === 0) break
        bytes.set(chunk, filled)
        filled += chunk.byteLength
      }
      return filled === wanted ? bytes : bytes.slice(0, filled)
    } finally {
      file.close()
    }
  }
