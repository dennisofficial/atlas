import { afterEach, beforeEach, describe, expect, it, jest } from 'bun:test'

import { DRAIN_STREAM_ABORT_CAP_MS } from '@dltech/atlas-host'

import { rigHolderTimersOf } from '../rig-timers'

const SCALED_MS = 200

const firedAfter = (args: { draining: boolean; ms: number; passMs: number }): boolean => {
  const timers = rigHolderTimersOf({
    draining: () => args.draining,
    drainAbortCapMs: SCALED_MS,
  })
  let fired = false
  timers.setTimeout(() => {
    fired = true
  }, args.ms)
  jest.advanceTimersByTime(args.passMs)
  return fired
}

describe('the holder timers of a rig host', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('ends the abort cap of a drain at the scaled time', () => {
    const cap = { draining: true, ms: DRAIN_STREAM_ABORT_CAP_MS }
    expect(firedAfter({ ...cap, passMs: SCALED_MS - 1 })).toBe(false)
    expect(firedAfter({ ...cap, passMs: SCALED_MS })).toBe(true)
  })

  it('keeps every other deadline, and the same one before the drain', () => {
    const before = { draining: false, ms: DRAIN_STREAM_ABORT_CAP_MS }
    expect(firedAfter({ ...before, passMs: DRAIN_STREAM_ABORT_CAP_MS - 1 })).toBe(false)
    expect(firedAfter({ ...before, passMs: DRAIN_STREAM_ABORT_CAP_MS })).toBe(true)
    expect(firedAfter({ draining: true, ms: 1_000, passMs: 999 })).toBe(false)
    expect(firedAfter({ draining: true, ms: 1_000, passMs: 1_000 })).toBe(true)
  })
})
