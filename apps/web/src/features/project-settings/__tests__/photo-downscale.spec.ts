import { describe, expect, it } from 'bun:test'

import { base64OfBytes, squareCropOf } from '../photo-downscale'

describe('squareCropOf', () => {
  it('center-crops a wide image and caps the output side', () => {
    expect(squareCropOf({ width: 2000, height: 1000, maxSide: 512 })).toEqual({
      sx: 500,
      sy: 0,
      side: 1000,
      size: 512,
    })
  })

  it('center-crops a tall image', () => {
    expect(squareCropOf({ width: 300, height: 501, maxSide: 512 })).toEqual({
      sx: 0,
      sy: 100,
      side: 300,
      size: 300,
    })
  })

  it('keeps a small square image at its own size', () => {
    expect(squareCropOf({ width: 64, height: 64, maxSide: 512 }).size).toBe(64)
  })
})

describe('base64OfBytes', () => {
  it('encodes bytes the way the server decodes them', () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 255])
    expect(base64OfBytes(bytes)).toBe(Buffer.from(bytes).toString('base64'))
  })

  it('encodes large buffers in chunks', () => {
    const bytes = new Uint8Array(100_000).map((_, index) => index % 256)
    expect(base64OfBytes(bytes)).toBe(Buffer.from(bytes).toString('base64'))
  })
})
