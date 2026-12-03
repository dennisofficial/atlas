import { describe, expect, it } from 'bun:test'

import {
  lastSessionPillFrame,
  rememberSessionPillFrame,
  subscribeSessionPillFrame,
} from '../session-pill-frame'

describe('session pill frame', () => {
  it('keeps the rounded edges of the last pill drawn', () => {
    rememberSessionPillFrame({ left: 0.4, width: 456.6 })
    expect(lastSessionPillFrame()).toEqual({ left: 0, right: 457, width: 457 })
  })

  it('notifies on a new frame and keeps the same snapshot for a repeat', () => {
    let notified = 0
    const stop = subscribeSessionPillFrame(() => {
      notified += 1
    })
    rememberSessionPillFrame({ left: 20, width: 409 })
    const first = lastSessionPillFrame()
    rememberSessionPillFrame({ left: 20, width: 409 })
    stop()
    expect(notified).toBe(1)
    expect(lastSessionPillFrame()).toBe(first)
  })
})
