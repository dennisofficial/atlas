import { describe, expect, it } from 'bun:test'

import {
  ArtifactPathError,
  PREVIEW_FILE,
  PREVIEW_TREE,
  previewPathOf,
  previewPrefixOf,
  previewVersionOfKey,
} from '../storage-path'

const ID = 'k7f2m9qxabcd'

describe('previewPrefixOf', () => {
  it('names the preview tree of one artifact', () => {
    expect(previewPrefixOf({ id: ID })).toBe(`artifacts/${ID}/_preview/`)
    expect(PREVIEW_TREE).toBe('_preview')
  })
})

describe('previewPathOf', () => {
  it('addresses the preview image of one version', () => {
    expect(previewPathOf({ id: ID, version: 12 })).toBe(`artifacts/${ID}/_preview/v12/preview.jpg`)
    expect(PREVIEW_FILE).toBe('preview.jpg')
  })

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'refuses the version %p',
    (version) => {
      expect(() => previewPathOf({ id: ID, version })).toThrow(ArtifactPathError)
    },
  )
})

describe('previewVersionOfKey', () => {
  it('parses the version folder of a stored preview key', () => {
    expect(previewVersionOfKey({ id: ID, key: `artifacts/${ID}/_preview/v7/preview.jpg` })).toBe(7)
  })

  it.each([
    `artifacts/${ID}/_preview/v0/preview.jpg`,
    `artifacts/${ID}/_preview/v01/preview.jpg`,
    `artifacts/${ID}/_preview/vx/preview.jpg`,
    `artifacts/${ID}/_preview/preview.jpg`,
    `artifacts/${ID}/_preview/`,
    `artifacts/${ID}/_route/v3/preview.jpg`,
    `artifacts/otherid/_preview/v3/preview.jpg`,
  ])('reads no version from the key %p', (key) => {
    expect(previewVersionOfKey({ id: ID, key })).toBeNull()
  })
})

describe('preview keys', () => {
  it('stays under the artifact preview prefix', () => {
    expect(previewPathOf({ id: ID, version: 3 }).startsWith(previewPrefixOf({ id: ID }))).toBe(true)
  })

  it('never collides with the route or source trees', () => {
    const key = previewPathOf({ id: ID, version: 3 })

    expect(key.includes('/_route/')).toBe(false)
    expect(key.includes('/_source/')).toBe(false)
  })
})
