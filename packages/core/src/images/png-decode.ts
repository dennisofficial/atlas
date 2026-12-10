import { type ImageSize, pngSize } from './limits'
import { joinBytes, type PngCodec, type RgbaImage, readUint32BE } from './png-bytes'

const SIGNATURE_LENGTH = 8

type PngHeader = { size: ImageSize; bitDepth: number; colourType: number }

// Samples per pixel by colour type, PNG spec section 6.1: grey 1, rgb 3, indexed 1, grey+alpha 2, rgba 4.
const CHANNELS: Readonly<Record<number, number>> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }

function parseChunks(
  bytes: Uint8Array,
): { header: PngHeader; palette: Uint8Array | null; idat: Uint8Array[] } | null {
  const size = pngSize(bytes)
  if (size === null) return null

  let header: PngHeader | null = null
  let palette: Uint8Array | null = null
  const idat: Uint8Array[] = []

  let offset = SIGNATURE_LENGTH
  while (offset + 12 <= bytes.byteLength) {
    const length = readUint32BE(bytes, offset)
    const type = String.fromCharCode(
      bytes[offset + 4] ?? 0,
      bytes[offset + 5] ?? 0,
      bytes[offset + 6] ?? 0,
      bytes[offset + 7] ?? 0,
    )
    const data = bytes.subarray(offset + 8, offset + 8 + length)
    if (data.byteLength < length) return null

    if (type === 'IHDR') {
      if (length !== 13) return null
      const interlace = bytes[offset + 8 + 12] ?? 0
      if (interlace !== 0) return null
      header = {
        size,
        bitDepth: bytes[offset + 8 + 8] ?? 0,
        colourType: bytes[offset + 8 + 9] ?? 0,
      }
    } else if (type === 'PLTE') {
      palette = new Uint8Array(data)
    } else if (type === 'IDAT') {
      idat.push(new Uint8Array(data))
    } else if (type === 'IEND') {
      break
    }

    offset += 12 + length
  }

  return header === null ? null : { header, palette, idat }
}

function unpackRowBits(row: Uint8Array, width: number, depth: number): Uint8Array {
  const samples = new Uint8Array(width)
  const mask = (1 << depth) - 1
  const perByte = 8 / depth

  for (let pixel = 0; pixel < width; pixel += 1) {
    const byte = row[Math.floor(pixel / perByte)] ?? 0
    const shift = 8 - depth * ((pixel % perByte) + 1)
    samples[pixel] = (byte >>> shift) & mask
  }

  return samples
}

// PNG spec section 6.6: `left` and `upLeft` step back one whole pixel, not one byte.
function unfilter(args: {
  raw: Uint8Array
  size: ImageSize
  scanlineBytes: number
  pixelBytes: number
}): Uint8Array | null {
  const { raw, size, scanlineBytes, pixelBytes } = args
  const expected = size.height * (1 + scanlineBytes)
  if (raw.byteLength < expected) return null

  const rows = new Uint8Array(size.height * scanlineBytes)
  let prior = rows.subarray(0, 0)

  for (let y = 0; y < size.height; y += 1) {
    const start = y * (1 + scanlineBytes)
    const filter = raw[start] ?? 0
    if (filter > 4) return null

    const row = rows.subarray(y * scanlineBytes, (y + 1) * scanlineBytes)
    for (let x = 0; x < scanlineBytes; x += 1) {
      const value = raw[start + 1 + x] ?? 0
      const left = x >= pixelBytes ? (row[x - pixelBytes] ?? 0) : 0
      const up = prior[x] ?? 0
      const upLeft = x >= pixelBytes ? (prior[x - pixelBytes] ?? 0) : 0

      if (filter === 0) row[x] = value
      else if (filter === 1) row[x] = (value + left) & 0xff
      else if (filter === 2) row[x] = (value + up) & 0xff
      else if (filter === 3) row[x] = (value + Math.floor((left + up) / 2)) & 0xff
      else {
        const p = left + up - upLeft
        const toLeft = Math.abs(p - left)
        const toUp = Math.abs(p - up)
        const toUpLeft = Math.abs(p - upLeft)
        row[x] =
          (value + (toLeft <= toUp && toLeft <= toUpLeft ? left : toUp <= toUpLeft ? up : upLeft)) &
          0xff
      }
    }

    prior = row
  }

  return rows
}

export function decodePng(bytes: Uint8Array, codec: PngCodec): RgbaImage | null {
  const parsed = parseChunks(bytes)
  if (parsed === null || parsed.idat.length === 0) return null
  const { header, palette, idat } = parsed

  const channels = CHANNELS[header.colourType]
  if (channels === undefined) return null
  if (
    header.bitDepth !== 8 &&
    header.bitDepth !== 4 &&
    header.bitDepth !== 2 &&
    header.bitDepth !== 1
  )
    return null
  if (header.bitDepth !== 8 && header.colourType !== 0 && header.colourType !== 3) return null
  if (header.colourType === 3 && palette === null) return null

  const { width, height } = header.size
  if (width <= 0 || height <= 0) return null

  const scanlineBytes = Math.ceil((width * channels * header.bitDepth) / 8)

  let inflated: Uint8Array
  try {
    inflated = new Uint8Array(codec.inflate(joinBytes(idat)))
  } catch {
    return null
  }

  const pixelBytes = Math.max(1, Math.ceil((channels * header.bitDepth) / 8))
  const rows = unfilter({ raw: inflated, size: header.size, scanlineBytes, pixelBytes })
  if (rows === null) return null

  const rgba = new Uint8Array(width * height * 4)

  for (let y = 0; y < height; y += 1) {
    const row = rows.subarray(y * scanlineBytes, (y + 1) * scanlineBytes)
    const packed =
      header.bitDepth === 8 ? null : unpackRowBits(row, width * channels, header.bitDepth)

    for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * 4

      if (packed !== null) {
        const index = packed[x] ?? 0
        if (header.colourType === 3) {
          rgba[at] = palette?.[index * 3] ?? 0
          rgba[at + 1] = palette?.[index * 3 + 1] ?? 0
          rgba[at + 2] = palette?.[index * 3 + 2] ?? 0
          rgba[at + 3] = 255
        } else {
          const shade = Math.round((index * 255) / ((1 << header.bitDepth) - 1))
          rgba[at] = shade
          rgba[at + 1] = shade
          rgba[at + 2] = shade
          rgba[at + 3] = 255
        }
        continue
      }

      const sample = x * channels
      if (header.colourType === 0) {
        const shade = row[sample] ?? 0
        rgba[at] = shade
        rgba[at + 1] = shade
        rgba[at + 2] = shade
        rgba[at + 3] = 255
      } else if (header.colourType === 2) {
        rgba[at] = row[sample] ?? 0
        rgba[at + 1] = row[sample + 1] ?? 0
        rgba[at + 2] = row[sample + 2] ?? 0
        rgba[at + 3] = 255
      } else if (header.colourType === 3) {
        const index = row[sample] ?? 0
        rgba[at] = palette?.[index * 3] ?? 0
        rgba[at + 1] = palette?.[index * 3 + 1] ?? 0
        rgba[at + 2] = palette?.[index * 3 + 2] ?? 0
        rgba[at + 3] = 255
      } else if (header.colourType === 4) {
        const shade = row[sample] ?? 0
        rgba[at] = shade
        rgba[at + 1] = shade
        rgba[at + 2] = shade
        rgba[at + 3] = row[sample + 1] ?? 255
      } else {
        rgba[at] = row[sample] ?? 0
        rgba[at + 1] = row[sample + 1] ?? 0
        rgba[at + 2] = row[sample + 2] ?? 0
        rgba[at + 3] = row[sample + 3] ?? 255
      }
    }
  }

  return { size: header.size, rgba }
}
