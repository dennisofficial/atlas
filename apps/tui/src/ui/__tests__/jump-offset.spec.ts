import { describe, expect, it } from 'bun:test'

import { jumpOffsetOf } from '../jump-offset'

const TALL_TRANSCRIPT = { viewportHeight: 600, scrollHeight: 10_000 }

describe('jumpOffsetOf', () => {
  it('puts the middle of the block at the middle of the viewport', () => {
    expect(jumpOffsetOf({ ...TALL_TRANSCRIPT, top: 2000, height: 200 })).toBe(1800)
  })

  it('keeps the top of a block taller than the viewport', () => {
    expect(jumpOffsetOf({ ...TALL_TRANSCRIPT, top: 2000, height: 900 })).toBe(2000)
  })

  it('treats a block of unknown height as a point', () => {
    expect(jumpOffsetOf({ ...TALL_TRANSCRIPT, top: 2000, height: 0 })).toBe(1700)
  })

  it('clamps to the start of the transcript', () => {
    expect(jumpOffsetOf({ ...TALL_TRANSCRIPT, top: 100, height: 80 })).toBe(0)
  })

  it('clamps to the end of the transcript', () => {
    expect(jumpOffsetOf({ ...TALL_TRANSCRIPT, top: 9950, height: 80 })).toBe(9400)
  })
})
