import { describe, expect, it } from 'bun:test'

import { HEADER_TITLE_MIN_WIDTH } from '../header-leading'
import { pillPlacementOf } from '../bar-title-slot'

describe('pillPlacementOf', () => {
  it('uses the estimate until the native bar reports its free slot', () => {
    expect(pillPlacementOf({ slot: null, estimatedWidth: 500 })).toEqual({
      frameWidth: 500,
      offset: 0,
      width: 500,
    })
  })

  it('fills the slot between the bar margins when nothing occludes the bar', () => {
    expect(
      pillPlacementOf({ slot: { barWidth: 600, minX: 16, maxX: 584 }, estimatedWidth: 500 }),
    ).toEqual({ frameWidth: 568, offset: 0, width: 568 })
  })

  it('ends the pill where the duo status cluster starts on the trailing side', () => {
    expect(
      pillPlacementOf({ slot: { barWidth: 626, minX: 16, maxX: 500 }, estimatedWidth: 578 }),
    ).toEqual({ frameWidth: 594, offset: 0, width: 484 })
  })

  it('starts the pill after an occlusion on the leading side', () => {
    expect(
      pillPlacementOf({ slot: { barWidth: 626, minX: 120, maxX: 610 }, estimatedWidth: 578 }),
    ).toEqual({ frameWidth: 594, offset: 104, width: 490 })
  })

  it('ignores a slot from a bar that has not been laid out', () => {
    expect(
      pillPlacementOf({ slot: { barWidth: 0, minX: 0, maxX: 0 }, estimatedWidth: 400 }),
    ).toEqual({ frameWidth: 400, offset: 0, width: 400 })
  })

  it('never makes the pill narrower than the title minimum', () => {
    expect(
      pillPlacementOf({ slot: { barWidth: 300, minX: 16, maxX: 100 }, estimatedWidth: 252 }).width,
    ).toBe(HEADER_TITLE_MIN_WIDTH)
  })
})
