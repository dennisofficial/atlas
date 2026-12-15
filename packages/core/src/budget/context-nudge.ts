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
  const invitation = `Your context holds about ${thousands(args.contextTokens)}k tokens. At a natural break, call ${ROTATE_CONTEXT_TOOL_NAME} if a handoff brief can replace the history. Tell it what to keep.`
  const saving =
    'Before rotating, save key state in $ATLAS_CONTEXT_DIR if permitted. Point the brief to relevant files such as plan.md, decisions.md or evidence/.'
  const threshold =
    args.rotateAtTokens <= 0
      ? ''
      : ` At ${thousands(args.rotateAtTokens)}k tokens the context rotates by itself.`
  return `${invitation} ${saving}${threshold}`
}
