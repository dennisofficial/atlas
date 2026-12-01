import { describe, expect, it } from 'bun:test'

import {
  BLENDS_BELOW,
  DARK_BACKGROUND,
  LIGHT_BACKGROUND,
  edgeContrastOf,
  themedIconOf,
  type Rgb,
} from '..'

type Pixel = readonly [number, number, number, number]

const imageOf = (args: {
  width: number
  height: number
  pixelAt: (x: number, y: number) => Pixel
}) => {
  const rgba = new Uint8Array(args.width * args.height * 4)
  for (let y = 0; y < args.height; y += 1) {
    for (let x = 0; x < args.width; x += 1) {
      rgba.set(args.pixelAt(x, y), (y * args.width + x) * 4)
    }
  }
  return { width: args.width, height: args.height, rgba }
}

const tileOf = (colour: readonly [number, number, number]) =>
  imageOf({ width: 8, height: 8, pixelAt: () => [colour[0], colour[1], colour[2], 255] })

const contrastOf = (image: ReturnType<typeof imageOf>, background: Rgb) =>
  edgeContrastOf({ ...image, background })

describe('edgeContrastOf', () => {
  it('measures a black full-bleed tile against both backgrounds', () => {
    const black = tileOf([0, 0, 0])
    expect(contrastOf(black, DARK_BACKGROUND)).toBeCloseTo(1.37, 2)
    expect(contrastOf(black, LIGHT_BACKGROUND)).toBeCloseTo(18.76, 1)
  })

  it('reads 1 for a tile of exactly the background colour', () => {
    const same = tileOf([37, 37, 37])
    expect(contrastOf(same, DARK_BACKGROUND)).toBeCloseTo(1, 5)
  })

  it('measures a white tile against the light background', () => {
    expect(contrastOf(tileOf([255, 255, 255]), LIGHT_BACKGROUND)).toBeCloseTo(1.12, 2)
  })

  it('returns 1 for an image with no opaque pixel', () => {
    const clear = imageOf({ width: 4, height: 4, pixelAt: () => [255, 0, 0, 127] })
    expect(contrastOf(clear, DARK_BACKGROUND)).toBe(1)
  })

  it('measures only the silhouette of a transparent icon', () => {
    const triangle = imageOf({
      width: 12,
      height: 12,
      pixelAt: (x, y) => (y >= 2 && x >= 2 && x <= y ? [0, 0, 0, 255] : [255, 255, 255, 0]),
    })
    expect(contrastOf(triangle, DARK_BACKGROUND)).toBeCloseTo(1.37, 2)
    expect(contrastOf(triangle, LIGHT_BACKGROUND)).toBeCloseTo(18.76, 1)
  })

  it('ignores a bright interior when the rim is dark', () => {
    const ringed = imageOf({
      width: 9,
      height: 9,
      pixelAt: (x, y) => {
        const rim = x === 0 || y === 0 || x === 8 || y === 8
        return rim ? [0, 0, 0, 255] : [255, 255, 255, 255]
      },
    })
    expect(contrastOf(ringed, DARK_BACKGROUND)).toBeCloseTo(1.37, 2)
  })

  it('composites a half-covered edge pixel over the background', () => {
    const soft = imageOf({
      width: 3,
      height: 1,
      pixelAt: (x) => (x === 1 ? [255, 255, 255, 255] : [255, 255, 255, 0]),
    })
    const hard = contrastOf(soft, DARK_BACKGROUND)
    const antialiased = imageOf({
      width: 3,
      height: 1,
      pixelAt: (x) => (x === 1 ? [255, 255, 255, 128] : [255, 255, 255, 0]),
    })
    expect(contrastOf(antialiased, DARK_BACKGROUND)).toBeLessThan(hard)
    expect(contrastOf(antialiased, DARK_BACKGROUND)).toBeGreaterThan(1)
  })

  it('takes the median of the edge pixels', () => {
    const mostlyBlack = imageOf({
      width: 5,
      height: 1,
      pixelAt: (x) => (x === 0 ? [255, 255, 255, 255] : [0, 0, 0, 255]),
    })
    expect(contrastOf(mostlyBlack, DARK_BACKGROUND)).toBeCloseTo(1.37, 2)
  })
})

describe('BLENDS_BELOW', () => {
  it('counts a black tile on the dark page and a white tile on the light page as blending in', () => {
    expect(contrastOf(tileOf([0, 0, 0]), DARK_BACKGROUND)).toBeLessThan(BLENDS_BELOW)
    expect(contrastOf(tileOf([255, 255, 255]), LIGHT_BACKGROUND)).toBeLessThan(BLENDS_BELOW)
  })

  it('does not count a mid-blue tile as blending in on either page', () => {
    const blue = tileOf([60, 90, 220])
    expect(contrastOf(blue, DARK_BACKGROUND)).toBeGreaterThan(BLENDS_BELOW)
    expect(contrastOf(blue, LIGHT_BACKGROUND)).toBeGreaterThan(BLENDS_BELOW)
  })

  it('pins the threshold', () => {
    expect(BLENDS_BELOW).toBe(1.5)
  })
})

const measured = (file: string, light: number, dark: number) => ({
  file,
  contrast: { light, dark },
})

const CLEAR = 4
const BLENDING = 1.1

describe('themedIconOf', () => {
  it('returns undefined without a file', () => {
    expect(themedIconOf({})).toBeUndefined()
  })

  it('keeps each own variant when neither blends in', () => {
    expect(
      themedIconOf({ light: measured('l', CLEAR, CLEAR), dark: measured('d', CLEAR, CLEAR) }),
    ).toEqual({ light: 'l', dark: 'd' })
  })

  it('fills both slots from a single variant', () => {
    expect(themedIconOf({ light: measured('l', CLEAR, CLEAR) })).toEqual({ light: 'l', dark: 'l' })
    expect(themedIconOf({ dark: measured('d', CLEAR, CLEAR) })).toEqual({ light: 'd', dark: 'd' })
  })

  it('swaps in the other variant where the own one blends in and the other does not', () => {
    expect(
      themedIconOf({ light: measured('l', CLEAR, CLEAR), dark: measured('d', CLEAR, BLENDING) }),
    ).toEqual({ light: 'l', dark: 'l' })
    expect(
      themedIconOf({ light: measured('l', BLENDING, CLEAR), dark: measured('d', CLEAR, CLEAR) }),
    ).toEqual({ light: 'd', dark: 'd' })
  })

  it('flags the edge when both variants blend in on a theme', () => {
    expect(
      themedIconOf({
        light: measured('l', CLEAR, BLENDING),
        dark: measured('d', CLEAR, BLENDING),
      }),
    ).toEqual({ light: 'l', dark: 'd', darkEdge: true })
  })

  it('flags the edge when a lone variant blends in', () => {
    expect(themedIconOf({ dark: measured('d', BLENDING, BLENDING) })).toEqual({
      light: 'd',
      dark: 'd',
      lightEdge: true,
      darkEdge: true,
    })
  })

  it('flags only the theme that blends in', () => {
    expect(themedIconOf({ light: measured('l', BLENDING, CLEAR) })).toEqual({
      light: 'l',
      dark: 'l',
      lightEdge: true,
    })
  })
})
