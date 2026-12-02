import { describe, expect, it } from 'bun:test'

import { filesChangedOf } from '../files-changed'

const TWO_FILES = [
  'diff --git a/one.ts b/one.ts',
  '--- a/one.ts',
  '+++ b/one.ts',
  '@@ -1 +1,2 @@',
  '-one',
  '+uno',
  '+eins',
  'diff --git a/two.ts b/two.ts',
  '--- a/two.ts',
  '+++ b/two.ts',
  '@@ -5,2 +5 @@',
  '-two',
  '-dos',
  '+zwei',
].join('\n')

const ONE_FILE = [
  'diff --git a/one.ts b/one.ts',
  '--- a/one.ts',
  '+++ b/one.ts',
  '@@ -1 +1 @@',
  '-one',
  '+uno',
].join('\n')

describe('filesChangedOf', () => {
  it('counts the files of one patch and their lines', () => {
    expect(filesChangedOf([TWO_FILES])).toEqual({ count: 2, added: 3, removed: 3 })
  })

  it('counts a path edited by two patches once and sums both', () => {
    expect(filesChangedOf([ONE_FILE, ONE_FILE])).toEqual({ count: 1, added: 2, removed: 2 })
  })

  it('ignores prose that parses to no file', () => {
    expect(filesChangedOf(['no diff here', 'still nothing'])).toBeNull()
  })

  it('is null for an empty list', () => {
    expect(filesChangedOf([])).toBeNull()
  })
})
