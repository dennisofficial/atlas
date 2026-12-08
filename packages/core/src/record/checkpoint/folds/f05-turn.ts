import { EInputConsumed } from '../../event'
import { EMessageOrigin, saidBy } from '../../../events/body'
import type { ETurnEndedBy, ETurnOutcome, OpenTurn } from '../../turns'
import { isCached, type StepInput } from '../types'
import * as work from './f05-work'

export type OpenTurnFold = OpenTurn & { seq: number; prevEndSeq: number }

export type LastTurnEnded = {
  turnId: string
  outcome: ETurnOutcome
  by: ETurnEndedBy
  operatorTurn?: boolean
}

export type TurnFold = {
  open: readonly OpenTurnFold[]
  lastEnded?: LastTurnEnded
  lastPromptSeq: number
  lastStopSeq: number
  lastAt: string | undefined
  lastEndSeq: number
  operatorBeforeLastEnd: boolean
  operatorSinceLastEnd: boolean
  work: work.WorkFold
}

export const initial: TurnFold = {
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
    open: index < 0 ? fold.open : fold.open.filter((_, at) => at !== index),
    operatorBeforeLastEnd: fold.operatorSinceLastEnd,
    operatorSinceLastEnd: false,
  }
  if (!input.visible) return ended
  const lastEnded: LastTurnEnded = {
    turnId: event.turnId,
    outcome: event.outcome,
    by: event.by,
    ...(event.notify === undefined ? {} : { operatorTurn: event.notify.operatorTurn }),
  }
  return { ...ended, lastEndSeq: event.seq, lastEnded }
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
  const prompts = withPrompts(boundary, event)
  const said = event.type === 'user-said' && saidBy(event) === EMessageOrigin.Operator
  return {
    ...prompts,
    lastAt: event.at,
    operatorSinceLastEnd: prompts.operatorSinceLastEnd || said,
    work: work.step(prompts.work, event),
  }
}

export const openTurnOfFold = (fold: TurnFold): OpenTurn | null => {
  const turn = fold.open.at(-1)
  return turn === undefined ? null : { turnId: turn.turnId, startedAt: turn.startedAt }
}

export const stopSettledPromptOfFold = (fold: TurnFold): boolean =>
  fold.lastPromptSeq >= 0 && fold.lastStopSeq > fold.lastPromptSeq

export const lastTurnEndedOfFold = (fold: TurnFold): LastTurnEnded | undefined => fold.lastEnded

export const operatorTurnOfFold = (fold: TurnFold): boolean =>
  fold.operatorBeforeLastEnd || fold.operatorSinceLastEnd

export const turnFloorOf = (fold: TurnFold): number | undefined => {
  const floors = fold.open.map((turn) => Math.min(turn.seq, turn.prevEndSeq + 1))
  return floors.length === 0 ? undefined : Math.min(...floors)
}

export const pendingWorkOfTurn = (fold: TurnFold) => work.pendingWorkOfFold(fold.work)
