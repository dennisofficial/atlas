import { describe, expect, it } from 'bun:test'

import { clipped } from '../clipped'

describe('clipped', () => {
  const cases: readonly [string, number, string][] = [
    ['  abc  ', 3, 'abc'],
    ['abcd', 3, 'ab…'],
    ['ab cd', 4, 'ab…'],
    ['abc', 1, 'a'],
    ['abc', 0, ''],
    ['abc', -2, ''],
    ['   ', 2, ''],
  ]

  for (const [text, maximum, expected] of cases) {
    it(`clips ${JSON.stringify(text)} at ${maximum} to ${JSON.stringify(expected)}`, () => {
      expect(clipped({ text, maximum })).toBe(expected)
    })
  }
})
