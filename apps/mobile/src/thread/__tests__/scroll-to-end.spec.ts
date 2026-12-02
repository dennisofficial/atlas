import { describe, expect, it } from 'bun:test'

import {
  EScrollSignal,
  FOLLOWING_TAIL,
  NEAR_BOTTOM_PX,
  showsScrollToEnd,
  tailFollowAfter,
} from '../tail-follow'

const metrics = ({
  offset,
  content,
  viewport,
}: {
  offset: number
  content: number
  viewport: number
}) => ({
  contentOffset: { y: offset },
  contentSize: { height: content },
  layoutMeasurement: { height: viewport },
})

const AT_END = metrics({ offset: 1200, content: 2000, viewport: 800 })

const pin = ({
  offset,
  content,
  viewport,
}: {
  offset: number
  content: number
  viewport: number
}) => ({ offset, contentHeight: content, viewportHeight: viewport })

const AWAY_FROM_END = pin({ offset: 700, content: 2000, viewport: 800 })

describe('showsScrollToEnd', () => {
  it('stays hidden while the transcript follows its tail', () => {
    expect(
      showsScrollToEnd({ following: true, hasRows: true, pin: AWAY_FROM_END, nativeBottom: 0 }),
    ).toBe(false)
  })

  it('stays hidden while the transcript has no rows', () => {
    expect(
      showsScrollToEnd({ following: false, hasRows: false, pin: AWAY_FROM_END, nativeBottom: 0 }),
    ).toBe(false)
  })

  it('stays hidden before the layout is measured', () => {
    expect(
      showsScrollToEnd({
        following: false,
        hasRows: true,
        pin: pin({ offset: 0, content: 0, viewport: 0 }),
        nativeBottom: 0,
      }),
    ).toBe(false)
    expect(
      showsScrollToEnd({
        following: false,
        hasRows: true,
        pin: pin({ offset: 0, content: 2000, viewport: 0 }),
        nativeBottom: 34,
      }),
    ).toBe(false)
  })

  it('stays hidden while the content fits the viewport', () => {
    expect(
      showsScrollToEnd({
        following: false,
        hasRows: true,
        pin: pin({ offset: -116, content: 500, viewport: 800 }),
        nativeBottom: 34,
      }),
    ).toBe(false)
  })

  it('stays hidden when the transcript rests at its end', () => {
    expect(
      showsScrollToEnd({
        following: false,
        hasRows: true,
        pin: pin({ offset: 1200, content: 2000, viewport: 800 }),
        nativeBottom: 0,
      }),
    ).toBe(false)
  })

  it('stays hidden when the system inset below the content rests it at the end', () => {
    expect(
      showsScrollToEnd({
        following: false,
        hasRows: true,
        pin: pin({ offset: 1200, content: 2000, viewport: 800 }),
        nativeBottom: 34,
      }),
    ).toBe(false)
  })

  it('stays hidden when the end is within the near bottom threshold', () => {
    expect(
      showsScrollToEnd({
        following: false,
        hasRows: true,
        pin: pin({ offset: 1200 - NEAR_BOTTOM_PX + 1, content: 2000, viewport: 800 }),
        nativeBottom: 0,
      }),
    ).toBe(false)
  })

  it('shows when a long transcript rests away from its end', () => {
    expect(
      showsScrollToEnd({ following: false, hasRows: true, pin: AWAY_FROM_END, nativeBottom: 0 }),
    ).toBe(true)
  })

  it('stays shown when content grows during deliberate reading', () => {
    expect(
      showsScrollToEnd({
        following: false,
        hasRows: true,
        pin: pin({ offset: 700, content: 3000, viewport: 800 }),
        nativeBottom: 0,
      }),
    ).toBe(true)
  })

  it('stays shown when a keyboard shrinks the viewport', () => {
    expect(
      showsScrollToEnd({
        following: false,
        hasRows: true,
        pin: pin({ offset: 700, content: 2000, viewport: 600 }),
        nativeBottom: 34,
      }),
    ).toBe(true)
  })

  it('hides when the reader lets go at the end', () => {
    const dragged = tailFollowAfter({
      state: FOLLOWING_TAIL,
      signal: EScrollSignal.BeginDrag,
      metrics: AT_END,
    })
    const released = tailFollowAfter({
      state: dragged,
      signal: EScrollSignal.EndDrag,
      metrics: AT_END,
    })
    expect(
      showsScrollToEnd({
        following: released.following,
        hasRows: true,
        pin: AWAY_FROM_END,
        nativeBottom: 0,
      }),
    ).toBe(false)
  })
})
