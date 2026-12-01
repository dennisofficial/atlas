import { describe, expect, it } from 'bun:test'
import { edgeContrastOf, LIGHT_BACKGROUND } from '@dltech/atlas-plugin-mcp/core'

import { EIconMediaType } from '../icon-files'
import { pixelsOf } from '../icon-pixels'
import { pngOf } from './icon-fixtures'

const JPEG_BLUE =
  '/9j/4AAQSkZJRgABAgAAAQABAAD//gAQTGF2YzYxLjE5LjEwMQD/2wBDAAgEBAQEBAUFBQUFBQYGBgYGBgYGBgYGBgYHBwcICAgHBwcGBgcHCAgICAkJCQgICAgJCQoKCgwMCwsODg4RERT/xABNAAEBAAAAAAAAAAAAAAAAAAAABgEBAQEAAAAAAAAAAAAAAAAAAAUHEAEAAAAAAAAAAAAAAAAAAAAAEQEAAAAAAAAAAAAAAAAAAAAA/8AAEQgAIAAgAwEiAAIRAAMRAP/aAAwDAQACEQMRAD8AngGjowAAAAAD/9k='

const WEBP_BLUE =
  'UklGRkYAAABXRUJQVlA4IDoAAAAwAwCdASogACAAPpFCnEolo6KhqAgAsBIJZQDIEoAAQFBQAP7qZf/+Zo/Sb6Td+P83KrNWtybXAAAA'

const bytesOfBase64 = (value: string) => new Uint8Array(Buffer.from(value, 'base64'))

const SAMPLES = [
  { mediaType: EIconMediaType.Png, bytes: pngOf(32, '#3c5adc') },
  { mediaType: EIconMediaType.Jpeg, bytes: bytesOfBase64(JPEG_BLUE) },
]

describe('pixelsOf', () => {
  for (const sample of SAMPLES) {
    it(`decodes ${sample.mediaType} into 64 px of opaque blue`, () => {
      const image = pixelsOf(sample)
      expect(image?.width).toBe(64)
      expect(image?.height).toBe(64)
      const [red = 0, green = 0, blue = 0, alpha = 0] = image?.rgba ?? []
      expect(alpha).toBe(255)
      expect(blue).toBeGreaterThan(red + 60)
      expect(blue).toBeGreaterThan(green + 30)
    })

    it(`reads the same contrast from a ${sample.mediaType} tile`, () => {
      const image = pixelsOf(sample)
      if (image === undefined) throw new Error('did not decode')
      expect(edgeContrastOf({ ...image, background: LIGHT_BACKGROUND })).toBeGreaterThan(2)
    })
  }

  it('measures nothing for a webp, which resvg-js 2.6.2 does not decode', () => {
    expect(
      pixelsOf({ bytes: bytesOfBase64(WEBP_BLUE), mediaType: EIconMediaType.Webp }),
    ).toBeUndefined()
  })

  it('answers nothing for bytes that are not an image', () => {
    expect(
      pixelsOf({ bytes: new Uint8Array([1, 2, 3]), mediaType: EIconMediaType.Png }),
    ).toBeUndefined()
  })
})
