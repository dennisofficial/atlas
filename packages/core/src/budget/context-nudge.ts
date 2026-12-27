import type { Event, EventOfType } from '../events/envelope'
import { latestReliefSeq } from '../record/rotation'
import { EContextThreadKind } from './context-thread-kind'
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
    'There is still room, so do not rotate now.',
    'Keep working until the whole current request is delivered: every planned step, its checks and your answer.',
    'A completed task-list item, a wait for CI or a sub-agent, and a follow-up, correction or approval from the operator are all part of the current request.',
    `Call ${ROTATE_CONTEXT_TOOL_NAME} only after that, when you start a different request.`,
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

export function contextLastReminderText(args: {
  contextTokens: number
  rotateAtTokens: number
}): string {
  return [
    sizeText(args.contextTokens),
    `At ${thousands(args.rotateAtTokens)}k tokens Atlas rotates it in the middle of your work.`,
    'Do not leave it to that rotation.',
    'Rotate now, even in the middle of a request.',
    `Finish only the step you are on, read its results and save your state, then call ${ROTATE_CONTEXT_TOOL_NAME} before anything else.`,
    'A wait for CI or a sub-agent counts as work that remains, so rotate before you end the turn to wait.',
    'If no work remains, finish without rotating.',
  ].join(' ')
}

const SAVE_THE_BRIEF =
  "Your parent's brief leaves with your history. First write its requirements, what is done and what remains to a file in $ATLAS_CONTEXT_DIR, and name that file in the instructions."

const FINISH_WHEN_NEARLY_DONE =
  'If only the final checks and your report remain, finish without rotating.'

export function subAgentNudgeText(contextTokens: number): string {
  return [
    sizeText(contextTokens),
    'Every step sends all of them again.',
    'Your whole brief is one request, so do not wait for a different one: rotate inside the brief.',
    `Finish the piece you are on now, such as one fix, one file or one check with its result. Then call ${ROTATE_CONTEXT_TOOL_NAME} before you start the next piece.`,
    SAVE_THE_BRIEF,
    FINISH_WHEN_NEARLY_DONE,
  ].join(' ')
}

export function subAgentReminderText(args: {
  contextTokens: number
  rotateAtTokens: number
}): string {
  return [
    sizeText(args.contextTokens),
    `At ${thousands(args.rotateAtTokens)}k tokens Atlas rotates it in the middle of your work.`,
    `Do not start another piece of the brief. Finish the step you are on, read its result, then call ${ROTATE_CONTEXT_TOOL_NAME}.`,
    SAVE_THE_BRIEF,
    FINISH_WHEN_NEARLY_DONE,
  ].join(' ')
}

type NudgeStage = { atTokens: number; text: string }

const halfwayBetween = (from: number, to: number): number => (from + to) / 2

function subAgentStagesOf(args: { used: number; tokens: TokenThresholds }): NudgeStage[] {
  const { nudgeAtTokens, rotateAtTokens } = args.tokens
  const nudge = { atTokens: nudgeAtTokens, text: subAgentNudgeText(args.used) }
  if (rotateAtTokens <= 0) return [nudge]
  return [
    nudge,
    {
      atTokens: halfwayBetween(nudgeAtTokens, rotateAtTokens),
      text: subAgentReminderText({ contextTokens: args.used, rotateAtTokens }),
    },
  ]
}

function sessionStagesOf(args: { used: number; tokens: TokenThresholds }): NudgeStage[] {
  const { nudgeAtTokens, rotateAtTokens } = args.tokens
  const nudge = { atTokens: nudgeAtTokens, text: contextNudgeText(args.used) }
  if (rotateAtTokens <= 0) return [nudge]
  const size = { contextTokens: args.used, rotateAtTokens }
  const reminderAtTokens = halfwayBetween(nudgeAtTokens, rotateAtTokens)
  return [
    nudge,
    { atTokens: reminderAtTokens, text: contextReminderText(size) },
    {
      atTokens: halfwayBetween(reminderAtTokens, rotateAtTokens),
      text: contextLastReminderText(size),
    },
  ]
}

export function contextNudgeDue(args: {
  events: readonly Event[]
  used: number
  tokens: TokenThresholds
  threadKind: EContextThreadKind
}): ContextNudge | undefined {
  const { used, tokens } = args
  const stagesOf =
    args.threadKind === EContextThreadKind.SubAgent ? subAgentStagesOf : sessionStagesOf
  const stage = stagesOf({ used, tokens }).findLast(({ atTokens }) => used >= atTokens)
  if (stage === undefined) return undefined

  const nudgedAtTokens = contextNudgeSince(args.events)?.contextTokens
  if (nudgedAtTokens !== undefined && nudgedAtTokens >= stage.atTokens) return undefined
  return { contextTokens: used, thresholdTokens: stage.atTokens, text: stage.text }
}
