import { describe, expect, it } from 'bun:test'

import { detailsCardFrameOf } from '../details-card-frame'

const BOTTOM_INSET = 160

describe('detailsCardFrameOf', () => {
  it('fits a phone in portrait with the full card width', () => {
    const frame = detailsCardFrameOf({
      screenWidth: 393,
      screenHeight: 852,
      headerBottom: 103,
      bottomInset: BOTTOM_INSET,
      sideInset: 0,
    })
    expect(frame).toEqual({ top: 111, right: 12, width: 360, maxHeight: 852 - 111 - 160 - 12 })
  })

  it('caps the width at 360 inside the folded Duo content width', () => {
    const contentWidth = 382
    const frame = detailsCardFrameOf({
      screenWidth: contentWidth,
      screenHeight: 678,
      headerBottom: 106,
      bottomInset: BOTTOM_INSET,
      sideInset: 0,
    })
    expect(frame.width).toBe(358)
    expect(frame.right).toBe(12)
    expect(frame.right + frame.width).toBeLessThanOrEqual(contentWidth)
    expect(contentWidth - frame.right - frame.width).toBe(12)
  })

  it('shrinks on a narrower screen', () => {
    const narrow = detailsCardFrameOf({
      screenWidth: 340,
      screenHeight: 678,
      headerBottom: 106,
      bottomInset: BOTTOM_INSET,
      sideInset: 0,
    })
    expect(narrow.width).toBe(316)
  })

  it('keeps the card at 360 wide on the open portrait Duo', () => {
    const frame = detailsCardFrameOf({
      screenWidth: 626,
      screenHeight: 890,
      headerBottom: 78 + 44,
      bottomInset: BOTTOM_INSET,
      sideInset: 0,
    })
    expect(frame.width).toBe(360)
    expect(frame.top).toBe(130)
    expect(frame.maxHeight).toBe(890 - 130 - 160 - 12)
  })

  it('leaves less height in landscape', () => {
    const frame = detailsCardFrameOf({
      screenWidth: 852,
      screenHeight: 393,
      headerBottom: 56,
      bottomInset: 120,
      sideInset: 0,
    })
    expect(frame.maxHeight).toBe(393 - 64 - 120 - 12)
  })

  it('moves the right edge in by the side inset', () => {
    const frame = detailsCardFrameOf({
      screenWidth: 852,
      screenHeight: 393,
      headerBottom: 56,
      bottomInset: 120,
      sideInset: 62,
    })
    expect(frame.right).toBe(74)
  })

  it('never reports a negative height', () => {
    const frame = detailsCardFrameOf({
      screenWidth: 393,
      screenHeight: 300,
      headerBottom: 103,
      bottomInset: 400,
      sideInset: 0,
    })
    expect(frame.maxHeight).toBe(0)
  })
})
