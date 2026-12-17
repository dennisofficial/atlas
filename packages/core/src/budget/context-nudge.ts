import type { Event, EventOfType } from '../events/envelope'
import { latestReliefSeq } from '../record/rotation'
import { TOKENS_PER_SETTING_UNIT } from './relief-policy'

export const CONTEXT_NUDGE_LIFETIME_STEPS = Number.MAX_SAFE_INTEGER

export function contextNudgeSince(events: readonly Event[]): EventOfType<'nudge'> | undefined {
  const after = latestReliefSeq(events) ?? 0
  return events.findLast(
    (event): event is EventOfType<'nudge'> =>
      event.type === 'nudge' && event.contextTokens !== undefined && event.seq > after,
  )
}

const thousands = (tokens: number): number => Math.round(tokens / TOKENS_PER_SETTING_UNIT)

export function contextNudgeText(args: { contextTokens: number; rotateAtTokens: number }): string {
  const size = `Your context holds about ${thousands(args.contextTokens)}k tokens.`
  const priority =
    'No action is needed now. Answer the current question or finish the current task first, including checking any test results. You can finish without rotating.'
  const threshold =
    args.rotateAtTokens <= 0
      ? ''
      : ` At ${thousands(args.rotateAtTokens)}k tokens the context rotates by itself.`
  return `${size}${threshold} ${priority}`
}
