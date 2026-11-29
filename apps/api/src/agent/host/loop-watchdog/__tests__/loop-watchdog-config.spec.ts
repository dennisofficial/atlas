import { describe, expect, it } from 'bun:test'
import { DEFAULT_LOOP_POLICY } from '../loop-judge'
import { resolveLoopPolicy } from '../loop-watchdog-config'

describe('resolveLoopPolicy', () => {
  it('uses the default policy', () => {
    expect(resolveLoopPolicy({})).toEqual(DEFAULT_LOOP_POLICY)
  })

  it('is off when ATLAS_LOOP_WATCHDOG is 0', () => {
    expect(resolveLoopPolicy({ ATLAS_LOOP_WATCHDOG: '0' })).toBeNull()
  })

  it('overrides thresholds and ignores junk', () => {
    expect(
      resolveLoopPolicy({
        ATLAS_LOOP_WATCHDOG_STALL_MS: '1500',
        ATLAS_LOOP_WATCHDOG_WINDOW_MS: 'soon',
        ATLAS_LOOP_WATCHDOG_BEAT_MS: '-5',
      }),
    ).toEqual({ ...DEFAULT_LOOP_POLICY, stallMs: 1_500 })
  })
})
