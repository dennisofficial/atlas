import { describe, expect, test } from 'bun:test'

import {
  railDenseIndexOf,
  railDenseOf,
  railDenseTopOf,
  railTickWidthOf,
  railPitchOf,
} from '../transcript-rail-layout'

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

describe('railDenseOf', () => {
  test('stays ticked while the minimum pitch still fits', () => {
    expect(railDenseOf({ count: 100, viewportHeight: 800 })).toBe(false)
    expect(railDenseOf({ count: 140, viewportHeight: 800 })).toBe(false)
  })

  test('turns dense once the minimum pitch overflows the fit height', () => {
    expect(railDenseOf({ count: 141, viewportHeight: 800 })).toBe(true)
    expect(railDenseOf({ count: 600, viewportHeight: 1080 })).toBe(true)
  })

  test('stays ticked without a measured viewport', () => {
    expect(railDenseOf({ count: 600, viewportHeight: 0 })).toBe(false)
    expect(railDenseOf({ count: 1, viewportHeight: 800 })).toBe(false)
  })
})

describe('railDenseTopOf', () => {
  test('spreads the marks over the whole rail height', () => {
    expect(railDenseTopOf({ index: 0, count: 600, height: 756 })).toBe(0)
    expect(railDenseTopOf({ index: 599, count: 600, height: 756 })).toBe(755)
    expect(railDenseTopOf({ index: 300, count: 601, height: 756 })).toBe(377.5)
  })
})

describe('railDenseIndexOf', () => {
  test('picks the nearest mark over the whole rail', () => {
    expect(railDenseIndexOf({ offsetY: 0, count: 600, height: 756 })).toBe(0)
    expect(railDenseIndexOf({ offsetY: 378, count: 600, height: 756 })).toBe(300)
    expect(railDenseIndexOf({ offsetY: 756, count: 600, height: 756 })).toBe(599)
  })

  test('clamps a pointer that left the rail', () => {
    expect(railDenseIndexOf({ offsetY: -40, count: 600, height: 756 })).toBe(0)
    expect(railDenseIndexOf({ offsetY: 900, count: 600, height: 756 })).toBe(599)
  })

  test('round trips every mark to its own row', () => {
    const count = 600
    const height = 756
    for (let index = 0; index < count; index += 1) {
      const top = railDenseTopOf({ index, count, height })
      expect(railDenseIndexOf({ offsetY: top, count, height })).toBe(index)
    }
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
