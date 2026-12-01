import Joi from 'joi'

export interface ILoopWatchdogEnv {
  ATLAS_LOOP_WATCHDOG?: string
  ATLAS_LOOP_WATCHDOG_BEAT_MS?: string
  ATLAS_LOOP_WATCHDOG_STALL_MS?: string
  ATLAS_LOOP_WATCHDOG_WINDOW_MS?: string
  ATLAS_LOOP_WATCHDOG_MIN_BEAT_RATIO?: string
}

export const loopWatchdogEnvSchema = {
  ATLAS_LOOP_WATCHDOG: Joi.string().allow('').optional(),
  ATLAS_LOOP_WATCHDOG_BEAT_MS: Joi.string().allow('').optional(),
  ATLAS_LOOP_WATCHDOG_STALL_MS: Joi.string().allow('').optional(),
  ATLAS_LOOP_WATCHDOG_WINDOW_MS: Joi.string().allow('').optional(),
  ATLAS_LOOP_WATCHDOG_MIN_BEAT_RATIO: Joi.string().allow('').optional(),
}
