import { describe, expect, test } from 'bun:test'

import { railPitchOf, railTickWidthOf } from '../transcript-rail-layout'

describe('railPitchOf', () => {
  test('keeps the rest pitch when the column fits', () => {
    expect(railPitchOf({ count: 5, viewportHeight: 800 })).toBe(20)
  })

  test('shrinks the pitch so the column fits in 70% of the viewport', () => {
    expect(railPitchOf({ count: 100, viewportHeight: 800 })).toBe(5)
    expect(railPitchOf({ count: 200, viewportHeight: 800 })).toBe(4)
  })

  test('never goes below the minimum pitch', () => {
    expect(railPitchOf({ count: 400, viewportHeight: 800 })).toBe(4)
  })

  test('falls back to the rest pitch without a measured viewport', () => {
    expect(railPitchOf({ count: 100, viewportHeight: 0 })).toBe(20)
    expect(railPitchOf({ count: 1, viewportHeight: 800 })).toBe(20)
  })
})

describe('railTickWidthOf', () => {
  test('rests at one width for every tick', () => {
    expect(railTickWidthOf({ index: 0, hoveredIndex: null })).toBe(12)
    expect(railTickWidthOf({ index: 7, hoveredIndex: null })).toBe(12)
  })

  test('widens the hovered tick and its neighbours', () => {
    expect(railTickWidthOf({ index: 4, hoveredIndex: 4 })).toBe(40)
    expect(railTickWidthOf({ index: 3, hoveredIndex: 4 })).toBe(24)
    expect(railTickWidthOf({ index: 5, hoveredIndex: 4 })).toBe(24)
    expect(railTickWidthOf({ index: 2, hoveredIndex: 4 })).toBe(16)
    expect(railTickWidthOf({ index: 6, hoveredIndex: 4 })).toBe(16)
    expect(railTickWidthOf({ index: 0, hoveredIndex: 4 })).toBe(12)
  })
})
