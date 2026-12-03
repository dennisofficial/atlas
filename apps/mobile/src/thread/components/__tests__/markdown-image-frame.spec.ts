import { describe, expect, test } from 'bun:test'

import {
  IMAGE_MAX_HEIGHT_RATIO,
  IMAGE_PLACEHOLDER_RATIO,
  imageFrameOf,
  isRemoteImageSource,
} from '../markdown-image-frame'

describe('imageFrameOf', () => {
  test('clamps a wide picture to the content width and keeps its shape', () => {
    expect(imageFrameOf({ width: 2000, height: 1000, contentWidth: 320 })).toEqual({
      width: 320,
      height: 160,
    })
  })

  test('leaves a picture narrower than the content at its own size', () => {
    expect(imageFrameOf({ width: 200, height: 100, contentWidth: 320 })).toEqual({
      width: 200,
      height: 100,
    })
  })

  test('caps a tall picture so one image cannot fill the transcript', () => {
    expect(imageFrameOf({ width: 400, height: 2000, contentWidth: 320 })).toEqual({
      width: 320,
      height: Math.round(320 * IMAGE_MAX_HEIGHT_RATIO),
    })
  })

  test('falls back to the placeholder shape without a natural size', () => {
    expect(imageFrameOf({ width: 0, height: 0, contentWidth: 320 })).toEqual({
      width: 320,
      height: Math.round(320 * IMAGE_PLACEHOLDER_RATIO),
    })
  })
})

describe('isRemoteImageSource', () => {
  test('accepts http, https and image data uris', () => {
    expect(isRemoteImageSource('https://example.com/a.png')).toBe(true)
    expect(isRemoteImageSource('http://example.com/a.png')).toBe(true)
    expect(isRemoteImageSource('data:image/png;base64,AAAA')).toBe(true)
  })

  test('rejects a local path and a non-image data uri', () => {
    expect(isRemoteImageSource('/tmp/a.png')).toBe(false)
    expect(isRemoteImageSource('data:text/plain,hi')).toBe(false)
  })
})
