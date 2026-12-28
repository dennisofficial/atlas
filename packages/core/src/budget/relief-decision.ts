import type { Event } from '../events/envelope'
import type { CallId } from '../events/ids'
import { autoRotateBeforeStep, EAutoRotate } from './auto-rotate'
import { type ContextNudge, contextNudgeDue } from './context-nudge'
import { EContextThreadKind } from './context-thread-kind'
import type { ReliefPolicy } from './relief-policy'
import { rotateRequestOf } from './rotate-request'

export enum EReliefTrigger {
  Self = 'self',
  Forced = 'forced',
  Auto = 'auto',
}

export enum EReliefDecision {
  Hold = 'hold',
  Nudge = 'nudge',
  Rotate = 'rotate',
}

export type ReliefFailures = {
  requestCallId?: CallId | undefined
  forcedAtTokens?: number | undefined
}

export const FORCED_RETRY_GROWTH_TOKENS = 50_000

export type ReliefChoice =
  | { kind: EReliefDecision.Hold }
  | ({ kind: EReliefDecision.Nudge } & ContextNudge)
  | {
      kind: EReliefDecision.Rotate
      trigger: EReliefTrigger
      instructions?: string | undefined
      callId?: CallId | undefined
    }

const HOLD: ReliefChoice = { kind: EReliefDecision.Hold }

const forcedDue = (args: {
  used: number | null
  rotateAtTokens: number
  failures: ReliefFailures
}): boolean => {
  const { used, rotateAtTokens, failures } = args
  if (used === null || rotateAtTokens <= 0 || used < rotateAtTokens) return false
  if (failures.forcedAtTokens === undefined) return true
  return used >= failures.forcedAtTokens + FORCED_RETRY_GROWTH_TOKENS
}

const forcedBackingOff = (args: {
  used: number | null
  rotateAtTokens: number
  failures: ReliefFailures
}): boolean =>
  args.failures.forcedAtTokens !== undefined &&
  args.rotateAtTokens > 0 &&
  args.used !== null &&
  args.used >= args.rotateAtTokens

const nudgeOf = (args: {
  events: readonly Event[]
  used: number | null
  policy: ReliefPolicy
  threadKind: EContextThreadKind
}): ReliefChoice | undefined => {
  const { used, policy } = args
  const tokens = policy.tokens
  if (used === null || tokens === undefined || tokens.nudgeAtTokens <= 0) return undefined
  if (tokens.rotateAtTokens > 0 && used >= tokens.rotateAtTokens) return undefined
  const due = contextNudgeDue({ events: args.events, used, tokens, threadKind: args.threadKind })
  return due === undefined ? undefined : { kind: EReliefDecision.Nudge, ...due }
}

export function reliefDecisionOf(args: {
  events: readonly Event[]
  used: number | null
  window: number | null
  policy: ReliefPolicy
  threadKind: EContextThreadKind
  failures: ReliefFailures
  allowNudge: boolean
}): ReliefChoice {
  const { events, used, window, policy, failures } = args

  const request = rotateRequestOf(events)
  if (request !== undefined && request.callId !== failures.requestCallId) {
    return {
      kind: EReliefDecision.Rotate,
      trigger: EReliefTrigger.Self,
      callId: request.callId,
      ...(request.instructions === undefined ? {} : { instructions: request.instructions }),
    }
  }

  const rotateAtTokens = policy.tokens?.rotateAtTokens ?? 0
  if (policy.rotateEnabled === false && args.threadKind !== EContextThreadKind.SubAgent) return HOLD
  if (forcedDue({ used, rotateAtTokens, failures })) {
    return { kind: EReliefDecision.Rotate, trigger: EReliefTrigger.Forced }
  }
  if (forcedBackingOff({ used, rotateAtTokens, failures })) return HOLD

  const auto = autoRotateBeforeStep({ projected: used, window, atPercent: policy.atPercent })
  if (auto !== EAutoRotate.Hold)
    return { kind: EReliefDecision.Rotate, trigger: EReliefTrigger.Auto }

  if (!args.allowNudge) return HOLD
  return nudgeOf({ events, used, policy, threadKind: args.threadKind }) ?? HOLD
}
