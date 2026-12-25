import { promisify } from 'node:util'
import { constants, zstdCompress, zstdDecompress } from 'node:zlib'

const PACKED_PREFIX = 'zstd:'
const LEVEL = 3

const compress = promisify(zstdCompress)
const decompress = promisify(zstdDecompress)

export const packState = async (state: string): Promise<string> => {
  const packed = await compress(Buffer.from(state), {
    params: { [constants.ZSTD_c_compressionLevel]: LEVEL },
  })
  return `${PACKED_PREFIX}${packed.toString('base64')}`
}

export const unpackState = async (stored: string): Promise<string | undefined> => {
  if (!stored.startsWith(PACKED_PREFIX)) return stored
  try {
    const state = await decompress(Buffer.from(stored.slice(PACKED_PREFIX.length), 'base64'))
    return state.toString()
  } catch {
    return undefined
  }
}
