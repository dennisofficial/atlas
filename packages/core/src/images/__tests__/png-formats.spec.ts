import { deflateSync, inflateSync } from 'node:zlib'

import { describe, expect, it } from 'bun:test'

import { decodePng, downscaleRgba, encodePng, type PngCodec, type RgbaImage } from '../png'

const codec: PngCodec = {
  inflate: (bytes) => new Uint8Array(inflateSync(bytes)),
  deflate: (bytes) => new Uint8Array(deflateSync(bytes)),
}

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

const uint32 = (value: number): number[] => [
  (value >>> 24) & 0xff,
  (value >>> 16) & 0xff,
  (value >>> 8) & 0xff,
  value & 0xff,
]

const chunk = (type: string, data: readonly number[]): number[] => [
  ...uint32(data.length),
  ...[...type].map((letter) => letter.charCodeAt(0)),
  ...data,
  0,
  0,
  0,
  0,
]

type PngSpec = {
  width: number
  height: number
  bitDepth: number
  colourType: number
  rows: readonly (readonly number[])[]
  interlace?: number
  palette?: readonly number[]
  idatSplit?: number
}

const pngOf = (spec: PngSpec): Uint8Array => {
  const header = [
    ...uint32(spec.width),
    ...uint32(spec.height),
    spec.bitDepth,
    spec.colourType,
    0,
    0,
    spec.interlace ?? 0,
  ]
  const stream = [...deflateSync(new Uint8Array(spec.rows.flat()))]
  const split = spec.idatSplit ?? stream.length
  return new Uint8Array([
    ...SIGNATURE,
    ...chunk('IHDR', header),
    ...(spec.palette === undefined ? [] : chunk('PLTE', spec.palette)),
    ...chunk('IDAT', stream.slice(0, split)),
    ...(split < stream.length ? chunk('IDAT', stream.slice(split)) : []),
    ...chunk('IEND', []),
  ])
}

const paeth = (left: number, up: number, upLeft: number): number => {
  const p = left + up - upLeft
  const toLeft = Math.abs(p - left)
  const toUp = Math.abs(p - up)
  const toUpLeft = Math.abs(p - upLeft)
  if (toLeft <= toUp && toLeft <= toUpLeft) return left
  return toUp <= toUpLeft ? up : upLeft
}

const filtered = (args: {
  filter: number
  row: readonly number[]
  prior: readonly number[]
  pixelBytes: number
}): number[] => {
  const { filter, row, prior, pixelBytes } = args
  return [
    filter,
    ...row.map((value, x) => {
      const left = x >= pixelBytes ? (row[x - pixelBytes] ?? 0) : 0
      const up = prior[x] ?? 0
      const upLeft = x >= pixelBytes ? (prior[x - pixelBytes] ?? 0) : 0
      const predictors = [0, left, up, Math.floor((left + up) / 2), paeth(left, up, upLeft)]
      return (value - (predictors[filter] ?? 0)) & 0xff
    }),
  ]
}

const rgbaOf = (spec: PngSpec): number[] | null => {
  const decoded = decodePng(pngOf(spec), codec)
  return decoded === null ? null : [...decoded.rgba]
}

describe('decodePng colour types at 8 bits', () => {
  it('spreads grey across the channels, opaque', () => {
    expect(
      rgbaOf({ width: 2, height: 1, bitDepth: 8, colourType: 0, rows: [[0, 10, 250]] }),
    ).toEqual([10, 10, 10, 255, 250, 250, 250, 255])
  })

  it('reads rgb as opaque rgba', () => {
    expect(
      rgbaOf({ width: 1, height: 1, bitDepth: 8, colourType: 2, rows: [[0, 1, 2, 3]] }),
    ).toEqual([1, 2, 3, 255])
  })

  it('looks indexed pixels up in the palette', () => {
    const palette = [9, 8, 7, 60, 50, 40]
    expect(
      rgbaOf({ width: 2, height: 1, bitDepth: 8, colourType: 3, palette, rows: [[0, 1, 0]] }),
    ).toEqual([60, 50, 40, 255, 9, 8, 7, 255])
  })

  it('keeps the alpha of grey+alpha', () => {
    expect(
      rgbaOf({ width: 1, height: 1, bitDepth: 8, colourType: 4, rows: [[0, 70, 33]] }),
    ).toEqual([70, 70, 70, 33])
  })

  it('joins split IDAT chunks into one stream', () => {
    const rows = [
      [0, 1, 2, 3, 4, 5, 6, 7, 8],
      [0, 9, 10, 11, 12, 13, 14, 15, 16],
    ]
    expect(rgbaOf({ width: 2, height: 2, bitDepth: 8, colourType: 6, rows, idatSplit: 3 })).toEqual(
      rows.flatMap((row) => row.slice(1)),
    )
  })
})

describe('decodePng packed depths', () => {
  it('scales 1-bit grey to black and white across a partial byte', () => {
    expect(
      rgbaOf({ width: 3, height: 1, bitDepth: 1, colourType: 0, rows: [[0, 0b10100000]] }),
    ).toEqual([255, 255, 255, 255, 0, 0, 0, 255, 255, 255, 255, 255])
  })

  it('scales 2-bit and 4-bit grey to the full range', () => {
    expect(
      rgbaOf({ width: 2, height: 1, bitDepth: 2, colourType: 0, rows: [[0, 0b01100000]] }),
    ).toEqual([85, 85, 85, 255, 170, 170, 170, 255])
    expect(rgbaOf({ width: 2, height: 1, bitDepth: 4, colourType: 0, rows: [[0, 0x3f]] })).toEqual([
      51, 51, 51, 255, 255, 255, 255, 255,
    ])
  })

  it('looks 2-bit and 4-bit indices up in the palette', () => {
    const palette = [0, 0, 0, 10, 11, 12, 20, 21, 22, 30, 31, 32]
    expect(
      rgbaOf({ width: 3, height: 1, bitDepth: 2, colourType: 3, palette, rows: [[0, 0b11011000]] }),
    ).toEqual([30, 31, 32, 255, 10, 11, 12, 255, 20, 21, 22, 255])
    expect(
      rgbaOf({ width: 2, height: 1, bitDepth: 4, colourType: 3, palette, rows: [[0, 0x21]] }),
    ).toEqual([20, 21, 22, 255, 10, 11, 12, 255])
  })

  it('reads a missing palette entry as opaque black', () => {
    expect(
      rgbaOf({
        width: 1,
        height: 1,
        bitDepth: 1,
        colourType: 3,
        palette: [5, 6, 7],
        rows: [[0, 0x80]],
      }),
    ).toEqual([0, 0, 0, 255])
  })
})

describe('decodePng row filters', () => {
  const pixels = [
    [10, 200, 30, 250, 5, 99],
    [12, 190, 31, 0, 255, 100],
    [200, 3, 128, 64, 64, 64],
  ]

  for (const filter of [0, 1, 2, 3, 4]) {
    it(`reverses filter ${filter} one rgb pixel back, not one byte`, () => {
      const rows = pixels.map((row, y) =>
        filtered({ filter, row, prior: pixels[y - 1] ?? [], pixelBytes: 3 }),
      )
      const expected = pixels.flatMap((row) => [...row.slice(0, 3), 255, ...row.slice(3), 255])
      expect(rgbaOf({ width: 2, height: 3, bitDepth: 8, colourType: 2, rows })).toEqual(expected)
    })
  }

  it('steps one byte back for a packed row', () => {
    const row = [0b10110000, 0b01000000]
    const rows = [filtered({ filter: 1, row, prior: [], pixelBytes: 1 })]
    expect(
      rgbaOf({ width: 12, height: 1, bitDepth: 1, colourType: 0, rows })?.filter(
        (_value, index) => index % 4 === 0,
      ),
    ).toEqual([255, 0, 255, 255, 0, 0, 0, 0, 0, 255, 0, 0])
  })
})

describe('decodePng refusals', () => {
  const rgb = { width: 1, height: 1, colourType: 2, rows: [[0, 1, 2, 3]] }

  it('refuses interlaced, 16-bit and unknown colour types', () => {
    expect(rgbaOf({ ...rgb, bitDepth: 8, interlace: 1 })).toBeNull()
    expect(rgbaOf({ ...rgb, bitDepth: 16, rows: [[0, 0, 1, 0, 2, 0, 3]] })).toBeNull()
    expect(rgbaOf({ ...rgb, bitDepth: 8, colourType: 5 })).toBeNull()
  })

  it('refuses packed depths outside grey and palette', () => {
    expect(rgbaOf({ ...rgb, bitDepth: 4, rows: [[0, 0x12, 0x30]] })).toBeNull()
    expect(rgbaOf({ ...rgb, bitDepth: 3 })).toBeNull()
  })

  it('refuses a palette picture without a PLTE chunk', () => {
    expect(rgbaOf({ width: 1, height: 1, bitDepth: 8, colourType: 3, rows: [[0, 0]] })).toBeNull()
  })

  it('refuses an unknown filter type and a short stream', () => {
    expect(rgbaOf({ ...rgb, bitDepth: 8, rows: [[5, 1, 2, 3]] })).toBeNull()
    expect(rgbaOf({ ...rgb, bitDepth: 8, height: 2 })).toBeNull()
  })

  it('refuses a zero-sized picture', () => {
    expect(rgbaOf({ ...rgb, bitDepth: 8, width: 0, rows: [[0]] })).toBeNull()
  })

  it('refuses a truncated chunk and a malformed IHDR', () => {
    const whole = pngOf({ ...rgb, bitDepth: 8 })
    expect(decodePng(whole.subarray(0, whole.byteLength - 20), codec)).toBeNull()
    const badHeader = new Uint8Array(whole)
    badHeader[11] = 12
    expect(decodePng(badHeader, codec)).toBeNull()
  })
})

const idatRowFilters = (png: Uint8Array, stride: number): number[] => {
  const idat = png.subarray(8 + 25 + 8, png.byteLength - 12 - 4)
  const raw = inflateSync(idat)
  return Array.from(
    { length: raw.byteLength / (1 + stride) },
    (_unused, y) => raw[y * (1 + stride)] ?? -1,
  )
}

describe('encodePng', () => {
  const ramp = Array.from({ length: 8 }, (_unused, x) => [x * 30, x * 30, x * 30, 255]).flat()
  const noise = Array.from({ length: 32 }, (_unused, index) => (index * 97 + 13) % 256)
  const fall = Array.from({ length: 8 }, (_unused, x) => [
    250 - x * 30,
    250 - x * 30,
    250 - x * 30,
    255,
  ]).flat()
  const image: RgbaImage = {
    size: { width: 8, height: 5 },
    rgba: new Uint8Array([...ramp, ...ramp, ...noise, ...new Array(32).fill(0), ...fall]),
  }

  it('picks the cheapest filter for each row', () => {
    expect(idatRowFilters(encodePng(image, codec), 32)).toEqual([1, 2, 2, 0, 1])
  })

  it('writes the same bytes for the same picture', () => {
    const digest = new Bun.CryptoHasher('sha256').update(encodePng(image, codec)).digest('hex')
    expect(digest).toBe('f4ac25b8164c301750563d6a58e78382191da3b2eb3bc26f6a36b2868940024b')
  })
})

describe('downscaleRgba at a fractional ratio', () => {
  it('weights partly covered source pixels by their cover', () => {
    const rgba = new Uint8Array(
      Array.from({ length: 5 * 3 }, (_unused, index) => [
        index * 10,
        255 - index * 10,
        index,
        255,
      ]).flat(),
    )
    const scaled = downscaleRgba({ size: { width: 5, height: 3 }, rgba }, { width: 2, height: 2 })
    expect(scaled.size).toEqual({ width: 2, height: 2 })
    expect([...scaled.rgba]).toEqual([
      25, 230, 3, 255, 49, 206, 5, 255, 91, 164, 9, 255, 115, 140, 11, 255,
    ])
  })
})
