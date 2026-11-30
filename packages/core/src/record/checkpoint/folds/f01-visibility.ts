import { EMPTY_VISIBILITY, stepVisibility, type VisibilityState } from '../../visibility'
import type { StepInput } from '../types'

export const initial: VisibilityState = EMPTY_VISIBILITY

export const step = (state: VisibilityState, input: StepInput): VisibilityState =>
  stepVisibility(state, input.event)
