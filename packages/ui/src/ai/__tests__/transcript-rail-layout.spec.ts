import { describe, expect, test } from 'bun:test'

import {
  railCardTopOf,
  railCardWidthOf,
  railDenseIndexOf,
  railDenseOf,
  railDenseTopOf,
  railFitsInPane,
  railPitchOf,
  railTickOpacityOf,
  railTickWidthOf,
} from '../transcript-rail-layout'

describe('railCardWidthOf', () => {
  test('caps the card at the user bubble width', () => {
    expect(railCardWidthOf({ paneWidth: 1440 })).toBe(512)
  })

  test('keeps the card inside the space right of the rail', () => {
    expect(railCardWidthOf({ paneWidth: 500 })).toBe(424)
    expect(railCardWidthOf({ paneWidth: 60 })).toBe(0)
  })
})

describe('railCardTopOf', () => {
  test('centres the card on the hovered tick', () => {
    expect(railCardTopOf({ index: 2, count: 5, pitch: 10, paneHeight: 800, cardHeight: 100 })).toBe(
      -25,
    )
  })

  test('pulls a card that would leave the top back into the viewport', () => {
    expect(railCardTopOf({ index: 0, count: 9, pitch: 10, paneHeight: 200, cardHeight: 288 })).toBe(
      -47,
    )
  })

  test('pulls a card that would leave the bottom back into the viewport', () => {
    expect(railCardTopOf({ index: 8, count: 9, pitch: 10, paneHeight: 300, cardHeight: 288 })).toBe(
      -97,
    )
  })
})

describe('railFitsInPane', () => {
  test('shows the rail once the gutter beside the column holds the ticks', () => {
    expect(railFitsInPane({ paneWidth: 992 })).toBe(true)
    expect(railFitsInPane({ paneWidth: 1440 })).toBe(true)
  })

  test('hides the rail when the column leaves less than a tick-width gutter', () => {
    expect(railFitsInPane({ paneWidth: 991 })).toBe(false)
    expect(railFitsInPane({ paneWidth: 896 })).toBe(false)
    expect(railFitsInPane({ paneWidth: 800 })).toBe(false)
  })

  test('hides the rail before the pane is measured', () => {
    expect(railFitsInPane({ paneWidth: 0 })).toBe(false)
  })
})

describe('railPitchOf', () => {
  test('keeps the rest pitch when the column fits', () => {
    expect(railPitchOf({ count: 5, viewportHeight: 800 })).toBe(10)
  })

  test('shrinks the pitch so the column fits in 70% of the viewport', () => {
    expect(railPitchOf({ count: 100, viewportHeight: 800 })).toBe(5)
    expect(railPitchOf({ count: 140, viewportHeight: 800 })).toBe(4)
  })

  test('never goes below the minimum pitch', () => {
    expect(railPitchOf({ count: 2000, viewportHeight: 800 })).toBe(4)
  })

  test('falls back to the rest pitch without a measured viewport', () => {
    expect(railPitchOf({ count: 1000, viewportHeight: 0 })).toBe(10)
    expect(railPitchOf({ count: 1, viewportHeight: 800 })).toBe(10)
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

describe('railTickOpacityOf', () => {
  test('rests at the dim tick and reaches full brightness at the reader', () => {
    expect(railTickOpacityOf({ focus: 0 })).toBe(0.35)
    expect(railTickOpacityOf({ focus: 1 })).toBe(1)
  })

  test('fades linearly between rest and full', () => {
    expect(railTickOpacityOf({ focus: 0.5 })).toBeCloseTo(0.675, 5)
    expect(railTickOpacityOf({ focus: 0.25 })).toBeCloseTo(0.5125, 5)
  })

  test('clamps a focus outside zero to one', () => {
    expect(railTickOpacityOf({ focus: -0.4 })).toBe(0.35)
    expect(railTickOpacityOf({ focus: 1.4 })).toBe(1)
  })
})
