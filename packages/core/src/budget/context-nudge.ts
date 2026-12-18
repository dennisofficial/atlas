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

export function contextNudgeText(contextTokens: number): string {
  return [
    `Your context holds about ${thousands(contextTokens)}k tokens.`,
    'No action is needed now.',
    'Keep working until all work in flight is finished, including the current task, its checks and any test results.',
    'Rotate only between tasks, once that work is done and substantial work remains.',
    'You can finish without rotating.',
  ].join(' ')
}
