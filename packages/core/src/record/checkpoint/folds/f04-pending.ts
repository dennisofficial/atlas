import { EMPTY_PENDING, stepPending, type PendingInputsState } from '../../pending-inputs'
import { isCached, type StepInput } from '../types'

export const initial: PendingInputsState = EMPTY_PENDING

export const step = (state: PendingInputsState, input: StepInput): PendingInputsState =>
  isCached(input) ? stepPending(state, input.event) : state
