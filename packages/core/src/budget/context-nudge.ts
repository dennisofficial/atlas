import type { Event, EventOfType } from '../events/envelope'
import { latestReliefSeq } from '../record/rotation'
import { TOKENS_PER_SETTING_UNIT } from './relief-policy'
import { ROTATE_CONTEXT_TOOL_NAME } from './rotate-request'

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
  const invitation = `Your context holds about ${thousands(args.contextTokens)}k tokens. If the history so far is no longer needed in full, call ${ROTATE_CONTEXT_TOOL_NAME} at a natural break, for example after finishing a sub-task: a handoff brief replaces your history and you go on from it. Pass instructions that name what the brief must keep.`
  if (args.rotateAtTokens <= 0) return invitation
  return `${invitation} At ${thousands(args.rotateAtTokens)}k tokens the context rotates by itself.`
}
