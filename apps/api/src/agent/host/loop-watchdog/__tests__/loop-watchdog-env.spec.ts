import { describe, expect, it } from 'bun:test'
import { VALID_ENV } from '../../../../_core/config/env/valid-env.fixture'
import { validatedEnvService } from '../../../../_core/config/env/validated-env'
import { DEFAULT_LOOP_POLICY } from '../loop-judge'
import { loopWatchdogEnvOf, resolveLoopPolicy } from '../loop-watchdog-config'

const bootPolicyOf = (settings: Record<string, string>) => {
  const env = validatedEnvService({ ...VALID_ENV, ...settings })
  return resolveLoopPolicy(loopWatchdogEnvOf(env))
}

describe('loop watchdog settings at boot', () => {
  it('runs the default policy when the env names none', () => {
    expect(bootPolicyOf({})).toEqual(DEFAULT_LOOP_POLICY)
  })

  it('is off only when ATLAS_LOOP_WATCHDOG is 0', () => {
    expect(bootPolicyOf({ ATLAS_LOOP_WATCHDOG: '0' })).toBeNull()
    expect(bootPolicyOf({ ATLAS_LOOP_WATCHDOG: 'off' })).toEqual(DEFAULT_LOOP_POLICY)
  })

  it('takes every threshold the env names', () => {
    expect(
      bootPolicyOf({
        ATLAS_LOOP_WATCHDOG_BEAT_MS: '250',
        ATLAS_LOOP_WATCHDOG_STALL_MS: '1500',
        ATLAS_LOOP_WATCHDOG_WINDOW_MS: '9000',
        ATLAS_LOOP_WATCHDOG_MIN_BEAT_RATIO: '0.5',
      }),
    ).toEqual({ beatEveryMs: 250, stallMs: 1_500, windowMs: 9_000, minBeatRatio: 0.5 })
  })

  it('boots with junk thresholds and keeps their defaults', () => {
    expect(
      bootPolicyOf({
        ATLAS_LOOP_WATCHDOG: '',
        ATLAS_LOOP_WATCHDOG_BEAT_MS: '-5',
        ATLAS_LOOP_WATCHDOG_STALL_MS: '',
        ATLAS_LOOP_WATCHDOG_WINDOW_MS: 'soon',
        ATLAS_LOOP_WATCHDOG_MIN_BEAT_RATIO: '0',
      }),
    ).toEqual(DEFAULT_LOOP_POLICY)
  })
})
