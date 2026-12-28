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

export type TurnFold = {
  prompts: readonly Prompt[]
  rotationPrompts: readonly Prompt[]
  lastOperatorPrompt: Prompt | undefined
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
  open: [],
  lastPromptSeq: -1,
  lastStopSeq: -1,
  lastAt: undefined,
  lastEndSeq: 0,
  operatorBeforeLastEnd: false,
  operatorSinceLastEnd: false,
  work: work.initial,
}

const withTurnBoundary = (fold: TurnFold, input: StepInput): TurnFold => {
  const { event } = input
  if (event.type === 'rotated') {
    const carried = fold.lastOperatorPrompt
    return { ...fold, rotationPrompts: carried === undefined ? [] : [carried] }
  }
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

export const step = (fold: TurnFold, input: StepInput): TurnFold =>
  isCached(input) ? stepCached(fold, input) : fold

const stepCached = (fold: TurnFold, input: StepInput): TurnFold => {
  const { event } = input
  const boundary = withTurnBoundary(fold, input)
  const turn = withPrompts(boundary, event)
  const said = event.type === 'user-said' && saidBy(event) === EMessageOrigin.Operator
  const prompt =
    input.visible &&
    said &&
    event.sender === undefined &&
    (event.lane === undefined || event.lane === ELane.Operator)
      ? toLoopEvent({ event })
      : undefined
  return {
    ...turn,
    prompts: prompt?.type === 'user-said' ? [...turn.prompts, prompt] : turn.prompts,
    lastAt: event.at,
    lastOperatorPrompt: prompt?.type === 'user-said' ? prompt : turn.lastOperatorPrompt,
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
