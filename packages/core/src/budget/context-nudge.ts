import type { Event, EventOfType } from '../events/envelope'
import { latestReliefSeq } from '../record/rotation'
import { TOKENS_PER_SETTING_UNIT, type TokenThresholds } from './relief-policy'
import { ROTATE_CONTEXT_TOOL_NAME } from './rotate-request'

export const CONTEXT_NUDGE_LIFETIME_STEPS = Number.MAX_SAFE_INTEGER

export type ContextNudge = { contextTokens: number; thresholdTokens: number; text: string }

export function contextNudgeSince(events: readonly Event[]): EventOfType<'nudge'> | undefined {
  const after = latestReliefSeq(events) ?? 0
  return events.findLast(
    (event): event is EventOfType<'nudge'> =>
      event.type === 'nudge' && event.contextTokens !== undefined && event.seq > after,
  )
}

const thousands = (tokens: number): number => Math.round(tokens / TOKENS_PER_SETTING_UNIT)

const sizeText = (contextTokens: number): string =>
  `Your context holds about ${thousands(contextTokens)}k tokens.`

export function contextNudgeText(contextTokens: number): string {
  return [
    sizeText(contextTokens),
    'Do not stop what you are doing.',
    'Finish the current task first, including its checks, logs and test results.',
    `Then, before you start the next task, call ${ROTATE_CONTEXT_TOOL_NAME}.`,
    'The next task is planned work that remains, or a new request that does not build on the current work.',
    'If no work remains, finish without rotating.',
  ].join(' ')
}

export function contextReminderText(args: {
  contextTokens: number
  rotateAtTokens: number
}): string {
  return [
    sizeText(args.contextTokens),
    `At ${thousands(args.rotateAtTokens)}k tokens Atlas rotates it in the middle of your work.`,
    `Finish the current task and its checks, then call ${ROTATE_CONTEXT_TOOL_NAME} before anything else.`,
    'If the task is too long for that, rotate at the end of its current step, after you read the results.',
    'If no work remains, finish without rotating.',
  ].join(' ')
}

const reminderAtTokensOf = (tokens: TokenThresholds): number =>
  tokens.rotateAtTokens <= 0
    ? Number.POSITIVE_INFINITY
    : (tokens.nudgeAtTokens + tokens.rotateAtTokens) / 2

export function contextNudgeDue(args: {
  events: readonly Event[]
  used: number
  tokens: TokenThresholds
}): ContextNudge | undefined {
  const { used, tokens } = args
  if (used < tokens.nudgeAtTokens) return undefined

  const nudgedAtTokens = contextNudgeSince(args.events)?.contextTokens
  const reminderAtTokens = reminderAtTokensOf(tokens)
  if (used < reminderAtTokens) {
    if (nudgedAtTokens !== undefined) return undefined
    return {
      contextTokens: used,
      thresholdTokens: tokens.nudgeAtTokens,
      text: contextNudgeText(used),
    }
  }

  if (nudgedAtTokens !== undefined && nudgedAtTokens >= reminderAtTokens) return undefined
  return {
    contextTokens: used,
    thresholdTokens: reminderAtTokens,
    text: contextReminderText({ contextTokens: used, rotateAtTokens: tokens.rotateAtTokens }),
  }
}
