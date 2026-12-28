import { ELane } from '../../../context/envelope'
import type { EventOfType } from '../../../events/envelope'
import { EInputConsumed } from '../../event'
import { toLoopEvent } from '../../loop-events'
import { EMessageOrigin, saidBy } from '../../../events/body'
import type { OpenTurn } from '../../turns'
import { isCached, type SeqRef, type StepInput } from '../types'
import * as work from './f05-work'

export type OpenTurnFold = OpenTurn & { seq: number; prevEndSeq: number }

type Prompt = EventOfType<'user-said'> | SeqRef

export type CarriedMessage = EventOfType<'user-said'> | EventOfType<'assistant-said'> | SeqRef

export type TurnFold = {
  prompts: readonly Prompt[]
  rotationPrompts: readonly CarriedMessage[]
  lastOperatorPrompt: Prompt | undefined
  lastReply: CarriedMessage | undefined
  lastReplyBeforePrompt: CarriedMessage | undefined
  open: readonly OpenTurnFold[]
  lastPromptSeq: number
  lastStopSeq: number
  lastAt: string | undefined
  lastEndSeq: number
  operatorBeforeLastEnd: boolean
  operatorSinceLastEnd: boolean
  work: work.WorkFold
}

export const initial: TurnFold = {
  prompts: [],
  rotationPrompts: [],
  lastOperatorPrompt: undefined,
  lastReply: undefined,
  lastReplyBeforePrompt: undefined,
  open: [],
  lastPromptSeq: -1,
  lastStopSeq: -1,
  lastAt: undefined,
  lastEndSeq: 0,
  operatorBeforeLastEnd: false,
  operatorSinceLastEnd: false,
  work: work.initial,
}

const textOnly = (event: EventOfType<'assistant-said'>): EventOfType<'assistant-said'> => ({
  ...event,
  parts: event.parts.filter((part) => part.type === 'text'),
})

const replyTextOf = (event: EventOfType<'assistant-said'>): string =>
  textOnly(event)
    .parts.flatMap((part) => (part.type === 'text' ? [part.text] : []))
    .join('')

const hasText = (event: EventOfType<'assistant-said'>): boolean => replyTextOf(event).trim() !== ''

const carriedRotation = (fold: TurnFold): readonly CarriedMessage[] => {
  const prompt = fold.lastOperatorPrompt
  const reply = fold.lastReplyBeforePrompt
  if (reply === undefined) return prompt === undefined ? [] : [prompt]
  return prompt === undefined ? [reply] : [reply, prompt]
}

const withTurnBoundary = (fold: TurnFold, input: StepInput): TurnFold => {
  const { event } = input
  if (event.type === 'rotated') return { ...fold, rotationPrompts: carriedRotation(fold) }
  if (event.type === 'turn-started') {
    const started = {
      turnId: event.turnId,
      startedAt: event.at,
      seq: event.seq,
      prevEndSeq: fold.lastEndSeq,
    }
    return { ...fold, open: [...fold.open.filter((turn) => turn.turnId !== event.turnId), started] }
  }
  if (event.type !== 'turn-ended') return fold
  const index = fold.open.findLastIndex((turn) => turn.turnId === event.turnId)
  const ended = {
    ...fold,
    prompts: [],
    open: index < 0 ? fold.open : fold.open.filter((_, at) => at !== index),
    operatorBeforeLastEnd: fold.operatorSinceLastEnd,
    operatorSinceLastEnd: false,
  }
  return input.visible ? { ...ended, lastEndSeq: event.seq } : ended
}

const withPrompts = (fold: TurnFold, event: StepInput['event']): TurnFold => {
  if (event.type === 'user-said' || event.type === 'nudge' || event.type === 'resume-marked') {
    return { ...fold, lastPromptSeq: event.seq }
  }
  if (event.type === 'input-consumed' && event.consumed === EInputConsumed.Stop) {
    return { ...fold, lastStopSeq: event.seq }
  }
  return fold
}

const isOperatorSaid = (event: StepInput['event']): boolean =>
  event.type === 'user-said' &&
  saidBy(event) === EMessageOrigin.Operator &&
  event.sender === undefined &&
  (event.lane === undefined || event.lane === ELane.Operator)

const withCarriedReply = (fold: TurnFold, input: StepInput): TurnFold => {
  const { event } = input
  if (!input.surviving || event.type !== 'assistant-said') return fold
  const loop = toLoopEvent({ event })
  if (loop?.type !== 'assistant-said' || !hasText(loop)) return fold
  return { ...fold, lastReply: textOnly(loop) }
}

export const step = (fold: TurnFold, input: StepInput): TurnFold =>
  isCached(input) ? stepCached(fold, input) : withCarriedReply(fold, input)

const stepCached = (fold: TurnFold, input: StepInput): TurnFold => {
  const { event } = input
  const boundary = withTurnBoundary(fold, input)
  const turn = withPrompts(boundary, event)
  const said = event.type === 'user-said' && saidBy(event) === EMessageOrigin.Operator
  const prompt = input.visible && said && isOperatorSaid(event) ? toLoopEvent({ event }) : undefined
  const operator = input.surviving && isOperatorSaid(event) ? toLoopEvent({ event }) : undefined
  return {
    ...withCarriedReply(turn, input),
    prompts: prompt?.type === 'user-said' ? [...turn.prompts, prompt] : turn.prompts,
    lastAt: event.at,
    lastOperatorPrompt: operator?.type === 'user-said' ? operator : turn.lastOperatorPrompt,
    lastReplyBeforePrompt:
      operator === undefined
        ? turn.lastReplyBeforePrompt
        : (fold.lastReply ?? turn.lastReplyBeforePrompt),
    operatorSinceLastEnd: turn.operatorSinceLastEnd || said,
    work: work.step(turn.work, event),
  }
}

export const openTurnOfFold = (fold: TurnFold): OpenTurn | null => {
  const turn = fold.open.at(-1)
  return turn === undefined ? null : { turnId: turn.turnId, startedAt: turn.startedAt }
}

export const stopSettledPromptOfFold = (fold: TurnFold): boolean =>
  fold.lastPromptSeq >= 0 && fold.lastStopSeq > fold.lastPromptSeq

export const operatorTurnOfFold = (fold: TurnFold): boolean =>
  fold.operatorBeforeLastEnd || fold.operatorSinceLastEnd

export const turnFloorOf = (fold: TurnFold): number | undefined => {
  const floors = fold.open.map((turn) => Math.min(turn.seq, turn.prevEndSeq + 1))
  return floors.length === 0 ? undefined : Math.min(...floors)
}
