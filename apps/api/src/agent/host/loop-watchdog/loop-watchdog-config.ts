import type { EnvService } from '../../../_core/config/env/env.service'
import type { ILoopWatchdogEnv } from '../../../_core/config/env/sections/loop-watchdog'
import { DEFAULT_LOOP_POLICY, type LoopPolicy } from './loop-judge'

const POLICY_ENV: Record<keyof LoopPolicy, keyof ILoopWatchdogEnv> = {
  beatEveryMs: 'ATLAS_LOOP_WATCHDOG_BEAT_MS',
  stallMs: 'ATLAS_LOOP_WATCHDOG_STALL_MS',
  windowMs: 'ATLAS_LOOP_WATCHDOG_WINDOW_MS',
  minBeatRatio: 'ATLAS_LOOP_WATCHDOG_MIN_BEAT_RATIO',
}

export const loopWatchdogEnvOf = (
  env: Pick<EnvService, 'get'>,
): Record<keyof ILoopWatchdogEnv, string | undefined> => ({
  ATLAS_LOOP_WATCHDOG: env.get('ATLAS_LOOP_WATCHDOG'),
  ATLAS_LOOP_WATCHDOG_BEAT_MS: env.get('ATLAS_LOOP_WATCHDOG_BEAT_MS'),
  ATLAS_LOOP_WATCHDOG_STALL_MS: env.get('ATLAS_LOOP_WATCHDOG_STALL_MS'),
  ATLAS_LOOP_WATCHDOG_WINDOW_MS: env.get('ATLAS_LOOP_WATCHDOG_WINDOW_MS'),
  ATLAS_LOOP_WATCHDOG_MIN_BEAT_RATIO: env.get('ATLAS_LOOP_WATCHDOG_MIN_BEAT_RATIO'),
})

export function resolveLoopPolicy(env: Record<string, string | undefined>): LoopPolicy | null {
  if (env.ATLAS_LOOP_WATCHDOG === '0') return null
  const policy = { ...DEFAULT_LOOP_POLICY }
  for (const key of Object.keys(POLICY_ENV) as (keyof LoopPolicy)[]) {
    const value = Number(env[POLICY_ENV[key]])
    if (env[POLICY_ENV[key]] && Number.isFinite(value) && value > 0) policy[key] = value
  }
  return policy
}
