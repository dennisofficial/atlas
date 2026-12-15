import { describe, expect, it } from 'bun:test'

import { EFollowScroll, followFocusYOf, followScrollOf } from '../follow-scroll'

describe('followScrollOf', () => {
  const visible = { top: 100, bottom: 700 }

  it('keeps position when the block sits inside the visible band', () => {
    expect(followScrollOf({ block: { top: 200, bottom: 300 }, visible })).toBe(EFollowScroll.None)
  })

  it('scrolls up when the block top is above the band', () => {
    expect(followScrollOf({ block: { top: 80, bottom: 300 }, visible })).toBe(EFollowScroll.Up)
  })

  it('scrolls down when the block bottom passes the band bottom', () => {
    expect(followScrollOf({ block: { top: 400, bottom: 760 }, visible })).toBe(EFollowScroll.Down)
  })

  it('treats the band edges as inside', () => {
    expect(followScrollOf({ block: { top: 100, bottom: 700 }, visible })).toBe(EFollowScroll.None)
  })
})

describe('followFocusYOf', () => {
  it('points at the middle of the first sentence', () => {
    expect(followFocusYOf({ height: 400, fraction: 0.125 })).toBe(50)
  })

  it('points at a later sentence', () => {
    expect(followFocusYOf({ height: 400, fraction: 0.625 })).toBe(250)
  })

  it('clamps the fraction to the message', () => {
    expect(followFocusYOf({ height: 400, fraction: 2 })).toBe(400)
    expect(followFocusYOf({ height: 400, fraction: -1 })).toBe(0)
  })

  it('returns zero for a message with no height', () => {
    expect(followFocusYOf({ height: 0, fraction: 0.5 })).toBe(0)
  })
})
