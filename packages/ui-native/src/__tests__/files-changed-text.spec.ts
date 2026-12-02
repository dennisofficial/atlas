import { describe, expect, test } from 'bun:test'

import { filesChangedTextOf } from '../files-changed-text'

describe('filesChangedTextOf', () => {
  test('names one changed file with the added and removed counts', () => {
    expect(filesChangedTextOf({ count: 1, added: 3, removed: 0 })).toEqual({
      files: '1 file',
      added: '+3',
      removed: '\u22120',
    })
  })

  test('keeps the plural and the long counts of a large change', () => {
    expect(filesChangedTextOf({ count: 7, added: 484, removed: 328 })).toEqual({
      files: '7 files',
      added: '+484',
      removed: '\u2212328',
    })
  })
})
