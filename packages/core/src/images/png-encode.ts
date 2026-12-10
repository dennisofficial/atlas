import {
  encodeChunk,
  joinBytes,
  PNG_SIGNATURE,
  type PngCodec,
  type RgbaImage,
  uint32BEBytes,
} from './png-bytes'

const signedMagnitude = (byte: number): number => (byte < 128 ? byte : 256 - byte)

function cheapestFilteredRow(args: {
  row: Uint8Array
  prior: Uint8Array | null
  pixelBytes: number
}): Uint8Array {
  const { row, prior, pixelBytes } = args
  const stride = row.byteLength

  const raw = new Uint8Array(stride)
  const sub = new Uint8Array(stride)
  const up = new Uint8Array(stride)
  const average = new Uint8Array(stride)

  let rawScore = 0
  let subScore = 0
  let upScore = 0
  let averageScore = 0

  for (let x = 0; x < stride; x += 1) {
    const value = row[x] ?? 0
    const left = x >= pixelBytes ? (row[x - pixelBytes] ?? 0) : 0
    const above = prior?.[x] ?? 0

    const subbed = (value - left) & 0xff
    const upped = (value - above) & 0xff
    const averaged = (value - Math.floor((left + above) / 2)) & 0xff

    raw[x] = value
    sub[x] = subbed
    up[x] = upped
    average[x] = averaged

    rawScore += signedMagnitude(value)
    subScore += signedMagnitude(subbed)
    upScore += signedMagnitude(upped)
    averageScore += signedMagnitude(averaged)
  }

  let best = { filter: 0, bytes: raw, score: rawScore }
  for (const candidate of [
    { filter: 1, bytes: sub, score: subScore },
    { filter: 2, bytes: up, score: upScore },
    { filter: 3, bytes: average, score: averageScore },
  ]) {
    if (candidate.score < best.score) best = candidate
  }

  return joinBytes([new Uint8Array([best.filter]), best.bytes])
}

export function encodePng(image: RgbaImage, codec: PngCodec): Uint8Array {
  const { width, height } = image.size
  const stride = width * 4
  const filtered = new Uint8Array(height * (1 + stride))

  let prior: Uint8Array | null = null
  for (let y = 0; y < height; y += 1) {
    const row = image.rgba.subarray(y * stride, (y + 1) * stride)
    const filteredRow = cheapestFilteredRow({ row: new Uint8Array(row), prior, pixelBytes: 4 })
    filtered.set(filteredRow, y * (1 + stride))
    prior = new Uint8Array(row)
  }

  const header = joinBytes([
    uint32BEBytes(width),
    uint32BEBytes(height),
    new Uint8Array([8, 6, 0, 0, 0]),
  ])

  return joinBytes([
    PNG_SIGNATURE,
    encodeChunk('IHDR', header),
    encodeChunk('IDAT', new Uint8Array(codec.deflate(filtered))),
    encodeChunk('IEND', new Uint8Array(0)),
  ])
}
