import { describe, expect, it } from 'bun:test'
import sharp from 'sharp'

import { ImageRejectedError, MAX_PHOTO_INPUT_BYTES, SQUARE_PHOTO_EDGE } from '../src'
import { SharpImageNormalizer } from '../src/sharp-image-normalizer'

const solid = (args: { width: number; height: number }) =>
  sharp({
    create: { width: args.width, height: args.height, channels: 3, background: '#336699' },
  })

const rejectionOf = async (bytes: Uint8Array): Promise<unknown> =>
  new SharpImageNormalizer().squarePhoto({ bytes }).then(
    () => undefined,
    (error: unknown) => error,
  )

describe('SharpImageNormalizer', () => {
  it('center-crops a wide picture to a 256 px square webp', async () => {
    const png = new Uint8Array(await solid({ width: 900, height: 400 }).png().toBuffer())

    const photo = await new SharpImageNormalizer().squarePhoto({ bytes: png })

    const meta = await sharp(photo.bytes).metadata()
    expect(photo.mediaType).toBe('image/webp')
    expect(meta.format).toBe('webp')
    expect([meta.width, meta.height]).toEqual([SQUARE_PHOTO_EDGE, SQUARE_PHOTO_EDGE])
  })

  it('keeps only the first frame of an animated gif', async () => {
    const frameOf = (background: string) =>
      sharp({ create: { width: 40, height: 80, channels: 3, background } })
        .png()
        .toBuffer()
    const frames = await Promise.all(['#ff0000', '#0000ff', '#00ff00'].map(frameOf))
    const animated = new Uint8Array(
      await sharp(frames, { join: { animated: true } })
        .gif()
        .toBuffer(),
    )
    expect((await sharp(animated, { pages: -1 }).metadata()).pages).toBe(3)

    const photo = await new SharpImageNormalizer().squarePhoto({ bytes: animated })

    const meta = await sharp(photo.bytes, { pages: -1 }).metadata()
    expect(meta.pages ?? 1).toBe(1)
    expect([meta.width, meta.height]).toEqual([SQUARE_PHOTO_EDGE, SQUARE_PHOTO_EDGE])
    const stats = await sharp(photo.bytes).stats()
    expect(stats.dominant.r).toBeGreaterThan(200)
    expect(stats.dominant.b).toBeLessThan(60)
  })

  it('refuses bytes that are not a supported image', async () => {
    const error = await rejectionOf(new TextEncoder().encode('<svg></svg>'))
    expect(error).toBeInstanceOf(ImageRejectedError)
  })

  it('refuses an upload over the byte cap before decoding it', async () => {
    const png = new Uint8Array(await solid({ width: 4, height: 4 }).png().toBuffer())
    const padded = new Uint8Array(MAX_PHOTO_INPUT_BYTES + 1)
    padded.set(png)
    const error = await rejectionOf(padded)
    expect(error).toBeInstanceOf(ImageRejectedError)
    expect(error instanceof Error ? error.message : '').toContain('larger than')
  })

  it('refuses a picture wider than 8000 px before decoding it', async () => {
    const png = new Uint8Array(await solid({ width: 8001, height: 1 }).png().toBuffer())
    const error = await rejectionOf(png)
    expect(error instanceof Error ? error.message : '').toContain('8000')
  })

  it('refuses a truncated image', async () => {
    const png = new Uint8Array(await solid({ width: 64, height: 64 }).png().toBuffer())
    const error = await rejectionOf(png.slice(0, 40))
    expect(error).toBeInstanceOf(ImageRejectedError)
  })
})
