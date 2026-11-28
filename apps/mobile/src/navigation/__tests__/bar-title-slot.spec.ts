import { describe, expect, it } from 'bun:test'

import { pillPlacementOf } from '../bar-title-slot'
import { HEADER_TITLE_MIN_WIDTH } from '../header-leading'

describe('pillPlacementOf', () => {
  it('uses the estimate until the native bar reports its free slot', () => {
    expect(pillPlacementOf({ slot: null, estimatedWidth: 500 })).toEqual({
      frameWidth: 500,
      offset: 0,
      width: 500,
    })
  })

  it('follows the measured bar width instead of a stale estimate', () => {
    expect(
      pillPlacementOf({ slot: { barWidth: 382, minX: 0, maxX: 382 }, estimatedWidth: 578 }),
    ).toEqual({ frameWidth: 334, offset: 0, width: 334 })
  })

  it('ends the pill where the duo status cluster starts on the trailing side', () => {
    expect(
      pillPlacementOf({ slot: { barWidth: 626, minX: 0, maxX: 500 }, estimatedWidth: 578 }),
    ).toEqual({ frameWidth: 578, offset: 0, width: 476 })
  })

  it('starts the pill after an occlusion on the leading side', () => {
    expect(
      pillPlacementOf({ slot: { barWidth: 626, minX: 120, maxX: 626 }, estimatedWidth: 578 }),
    ).toEqual({ frameWidth: 578, offset: 96, width: 482 })
  })

  it('ignores a slot from a bar that has not been laid out', () => {
    expect(
      pillPlacementOf({ slot: { barWidth: 0, minX: 0, maxX: 0 }, estimatedWidth: 400 }),
    ).toEqual({ frameWidth: 400, offset: 0, width: 400 })
  })

  it('never makes the pill narrower than the title minimum', () => {
    expect(
      pillPlacementOf({ slot: { barWidth: 300, minX: 0, maxX: 100 }, estimatedWidth: 252 }).width,
    ).toBe(HEADER_TITLE_MIN_WIDTH)
  })
})
