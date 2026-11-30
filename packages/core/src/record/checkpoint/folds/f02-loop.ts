import { initialLoopState, stepLoopState, type LoopState } from '../../loop-state'
import { toLoopEvent } from '../../loop-events'
import type { StepInput } from '../types'

export type LoopFold = {
  state: LoopState
  contextFromSeq: number | undefined
  lastVisibleSeq: number
  assistantRef: number | undefined
}

export const initial: LoopFold = {
  state: initialLoopState(),
  contextFromSeq: undefined,
  lastVisibleSeq: 0,
  assistantRef: undefined,
}

export const step = (fold: LoopFold, input: StepInput): LoopFold => {
  if (!input.visible) return fold
  const { event } = input
  const loop = toLoopEvent({ event })
  const state = loop === undefined ? fold.state : stepLoopState(fold.state, loop)
  return {
    state,
    contextFromSeq: event.type === 'rotated' ? event.seq : fold.contextFromSeq,
    lastVisibleSeq: event.seq,
    assistantRef: state.lastAssistant === fold.state.lastAssistant ? fold.assistantRef : undefined,
  }
}

export const loopStateOfFold = (fold: LoopFold): LoopState => fold.state

export const oldestSeqOf = (values: Iterable<number>): number | undefined => {
  let oldest: number | undefined
  for (const seq of values) if (oldest === undefined || seq < oldest) oldest = seq
  return oldest
}

export const loopFloorOf = (fold: LoopFold): number | undefined =>
  oldestSeqOf([
    ...fold.state.pending.map((call) => call.seq),
    ...fold.state.approvals.values(),
    ...fold.state.parked.values(),
  ])
