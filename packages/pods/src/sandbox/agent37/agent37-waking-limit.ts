import { EWakeFailure, EWakeStage, WakeFailedError } from '../wake-failure'
import type { Agent37Instance } from './agent37-types'

export const AGENT37_WAKING_LIMIT_MS = 10 * 60_000

const minutesOf = (ms: number): number => Math.floor(ms / 60_000)

export const agent37WakingFailureOf = (args: {
  instanceId: string
  wakingForMs: number
}): WakeFailedError => {
  const sandboxReason = `Agent37 kept instance ${args.instanceId} waking for ${minutesOf(
    args.wakingForMs,
  )} min`
  const message = `${sandboxReason}. Your files are safe. Retry, or send a message to try again`
  return new WakeFailedError({
    message,
    report: {
      reason: EWakeFailure.Provider,
      stage: EWakeStage.Instance,
      instanceId: args.instanceId,
      elapsedMs: Math.round(args.wakingForMs),
      retries: 0,
      lastStatus: undefined,
      lastCode: 'waking',
      error: message,
      sandboxReason,
    },
  })
}

export type Agent37WakingLimit = (seen: Agent37Instance) => WakeFailedError | null

export const agent37WakingLimitOf = (args: {
  now: () => number
  limitMs?: number | undefined
}): Agent37WakingLimit => {
  const limitMs = args.limitMs ?? AGENT37_WAKING_LIMIT_MS
  let wakingSinceMs: number | undefined
  return (seen) => {
    if (seen.status !== 'waking') {
      wakingSinceMs = undefined
      return null
    }
    const atMs = args.now()
    if (wakingSinceMs === undefined) {
      wakingSinceMs = atMs
      return null
    }
    const wakingForMs = atMs - wakingSinceMs
    if (wakingForMs < limitMs) return null
    return agent37WakingFailureOf({ instanceId: seen.id, wakingForMs })
  }
}
