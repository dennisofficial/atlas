import { describe, expect, test } from 'bun:test'

import { isPathInside } from '../path-inside'

describe('isPathInside', () => {
  test.each([
    ['/work', '/work', true],
    ['/work', '/work/a', true],
    ['/work', '/work/a/b.ts', true],
    ['/work', '/work/..notes', true],
    ['/work', '/work-other', false],
    ['/work', '/work-other/a', false],
    ['/work', '/', false],
    ['/work/a', '/work', false],
    ['/work', '/other/work/a', false],
  ])('root %p, path %p: %p', (root, path, expected) => {
    expect(isPathInside({ root, path })).toBe(expected)
  })
})
