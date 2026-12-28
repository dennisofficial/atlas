import { describe, expect, test } from 'bun:test'

import { ENoticeScroll, noticeScrollOf } from '../notice-scroll'

describe('noticeScrollOf', () => {
  const long = { clientHeight: 256, scrollHeight: 4040, scrollTop: 0 }

  test('waits for both measurements and ignores subpixel rounding on a short notice', () => {
    expect(noticeScrollOf({ ...long, clientHeight: 0 })).toBe(ENoticeScroll.Fits)
    expect(noticeScrollOf({ ...long, scrollHeight: 0 })).toBe(ENoticeScroll.Fits)
    expect(noticeScrollOf({ ...long, scrollHeight: 256.3 })).toBe(ENoticeScroll.Fits)
  })

  test('allows a fractional scroll offset at the bottom', () => {
    expect(noticeScrollOf(long)).toBe(ENoticeScroll.More)
    expect(noticeScrollOf({ ...long, scrollTop: 3783 })).toBe(ENoticeScroll.More)
    expect(noticeScrollOf({ ...long, scrollTop: 3783.8 })).toBe(ENoticeScroll.End)
  })
})
