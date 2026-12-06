import { describe, expect, it } from 'bun:test'

import {
  PROJECT_PHOTO_FILE_PATTERN,
  projectPhotoFileOf,
  projectPhotoPathnameOf,
  projectPhotoUrlOf,
  sha256Hex,
  storeProjectPhoto,
} from '../src'
import { FakeImageNormalizer, FakeMediaStore } from '../src/testing'

describe('project photo files', () => {
  it('names a photo by the sha256 of its bytes', () => {
    const bytes = new Uint8Array([1, 2, 3])
    const file = projectPhotoFileOf(bytes)
    expect(file).toBe(`${sha256Hex(bytes)}.webp`)
    expect(PROJECT_PHOTO_FILE_PATTERN.test(file)).toBe(true)
  })

  it('builds the public url without doubling slashes', () => {
    expect(projectPhotoUrlOf({ publicUrl: 'https://api.test/', file: 'a.webp' })).toBe(
      'https://api.test/v1/project-photos/a.webp',
    )
  })

  it('stores the normalised bytes under project-photos and returns the file', async () => {
    const store = new FakeMediaStore()
    const normalizer = new FakeImageNormalizer()
    const bytes = new Uint8Array([9, 9])

    const file = await storeProjectPhoto({ store, normalizer, bytes })

    expect(normalizer.received).toEqual([bytes])
    const stored = store.contents.get(projectPhotoPathnameOf(file))
    expect(stored).toBeDefined()
    expect(file).toBe(projectPhotoFileOf(stored ?? new Uint8Array()))
  })

  it('stores nothing when the normalizer refuses the image', async () => {
    const store = new FakeMediaStore()
    const normalizer = new FakeImageNormalizer()
    normalizer.rejection = 'the image is corrupt'

    await expect(
      storeProjectPhoto({ store, normalizer, bytes: new Uint8Array([1]) }),
    ).rejects.toThrow('the image is corrupt')
    expect(store.blobs.size).toBe(0)
  })
})
