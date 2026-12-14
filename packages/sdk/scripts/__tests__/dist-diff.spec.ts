import { describe, expect, test } from 'bun:test'

import { changedDistFiles } from '../dist-diff'

describe('changedDistFiles', () => {
  test('finds nothing when every published file matches the build', () => {
    const digests = { 'index.js': 'a', 'package.json': 'b' }

    expect(changedDistFiles({ published: digests, built: { ...digests } })).toEqual([])
  })

  test('names a file whose contents changed', () => {
    expect(
      changedDistFiles({
        published: { 'index.js': 'a', 'tools.js': 'b' },
        built: { 'index.js': 'c', 'tools.js': 'b' },
      }),
    ).toEqual(['index.js'])
  })

  test('names files the build added or dropped', () => {
    expect(
      changedDistFiles({
        published: { 'index.js': 'a', 'tools.js': 'b' },
        built: { 'index.js': 'a', 'tools.d.ts': 'c' },
      }),
    ).toEqual(['tools.d.ts', 'tools.js'])
  })
})
