import { describe, expect, it } from 'bun:test'

import {
  BLENDS_BELOW_SHARE,
  DARK_BACKGROUND,
  LIGHT_BACKGROUND,
  themedIconOf,
  VISIBLE_CONTRAST_FROM,
  visibleShareOf,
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

const shareOf = (image: ReturnType<typeof imageOf>, background: Rgb) =>
  visibleShareOf({ ...image, background })

const blendsIn = (share: number) => share < BLENDS_BELOW_SHARE

describe('visibleShareOf', () => {
  it('reads 1 for a mid-blue tile on both pages', () => {
    const blue = tileOf([60, 90, 220])
    expect(shareOf(blue, DARK_BACKGROUND)).toBe(1)
    expect(shareOf(blue, LIGHT_BACKGROUND)).toBe(1)
  })

  it('reads 0 for a tile of exactly the background colour', () => {
    expect(shareOf(tileOf([37, 37, 37]), DARK_BACKGROUND)).toBe(0)
  })

  it('reads 0 for a black tile on the dark page and 1 on the light page', () => {
    expect(shareOf(tileOf([0, 0, 0]), DARK_BACKGROUND)).toBe(0)
    expect(shareOf(tileOf([0, 0, 0]), LIGHT_BACKGROUND)).toBe(1)
  })

  it('reads 0 for a white tile on the light page and 1 on the dark page', () => {
    expect(shareOf(tileOf([255, 255, 255]), LIGHT_BACKGROUND)).toBe(0)
    expect(shareOf(tileOf([255, 255, 255]), DARK_BACKGROUND)).toBe(1)
  })

  it('reads 0 for an image with no opaque pixel', () => {
    const clear = imageOf({ width: 4, height: 4, pixelAt: () => [255, 0, 0, 0] })
    expect(shareOf(clear, DARK_BACKGROUND)).toBe(0)
    expect(shareOf(clear, LIGHT_BACKGROUND)).toBe(0)
  })

  it('never counts a transparent pixel', () => {
    const glyph = imageOf({
      width: 10,
      height: 10,
      pixelAt: (x, y) =>
        x >= 4 && x <= 5 && y >= 4 && y <= 5 ? [255, 255, 255, 255] : [0, 0, 0, 0],
    })
    expect(shareOf(glyph, DARK_BACKGROUND)).toBe(1)
    expect(blendsIn(shareOf(glyph, DARK_BACKGROUND))).toBe(false)
  })

  it('weights each pixel by its alpha', () => {
    const half = imageOf({
      width: 2,
      height: 1,
      pixelAt: (x) => (x === 0 ? [255, 255, 255, 255] : [37, 37, 37, 255]),
    })
    expect(shareOf(half, DARK_BACKGROUND)).toBeCloseTo(0.5, 5)
    const faint = imageOf({
      width: 2,
      height: 1,
      pixelAt: (x) => (x === 0 ? [255, 255, 255, 255] : [37, 37, 37, 85]),
    })
    expect(shareOf(faint, DARK_BACKGROUND)).toBeCloseTo(0.75, 5)
  })

  it('composites a translucent pixel over the background before measuring', () => {
    const veil = imageOf({ width: 2, height: 2, pixelAt: () => [255, 255, 255, 12] })
    expect(shareOf(veil, DARK_BACKGROUND)).toBe(0)
    const stronger = imageOf({ width: 2, height: 2, pixelAt: () => [255, 255, 255, 128] })
    expect(shareOf(stronger, DARK_BACKGROUND)).toBe(1)
  })

  it('flags a near-invisible icon on the dark page and not on the light page', () => {
    const faint = imageOf({
      width: 16,
      height: 16,
      pixelAt: (x, y) => {
        const glyph = x >= 4 && x < 12 && y >= 4 && y < 12
        return glyph ? [0x2a, 0x2a, 0x2a, 255] : [0x26, 0x26, 0x26, 255]
      },
    })
    expect(blendsIn(shareOf(faint, DARK_BACKGROUND))).toBe(true)
    expect(blendsIn(shareOf(faint, LIGHT_BACKGROUND))).toBe(false)
  })

  it('does not flag a dark tile behind a light glyph on the dark page', () => {
    const tile = imageOf({
      width: 16,
      height: 16,
      pixelAt: (x, y) => {
        const glyph = x >= 3 && x < 13 && y >= 3 && y < 13
        return glyph ? [240, 240, 240, 255] : [10, 10, 10, 255]
      },
    })
    expect(shareOf(tile, DARK_BACKGROUND)).toBeCloseTo(100 / 256, 5)
    expect(blendsIn(shareOf(tile, DARK_BACKGROUND))).toBe(false)
  })

  it('flags an icon whose visible part is under a tenth of it', () => {
    const sliver = (visible: number) =>
      imageOf({
        width: 20,
        height: 10,
        pixelAt: (x) => (x < visible ? [255, 255, 255, 255] : [37, 37, 37, 255]),
      })
    expect(blendsIn(shareOf(sliver(1), DARK_BACKGROUND))).toBe(true)
    expect(blendsIn(shareOf(sliver(2), DARK_BACKGROUND))).toBe(false)
  })
})

describe('thresholds', () => {
  it('pins the visible contrast and the blending share', () => {
    expect(VISIBLE_CONTRAST_FROM).toBe(1.5)
    expect(BLENDS_BELOW_SHARE).toBe(0.1)
  })
})

const measured = (file: string, light: number, dark: number) => ({
  file,
  visibleShare: { light, dark },
})

const CLEAR = 1
const BLENDING = 0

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
