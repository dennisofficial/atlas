import { initialMeterState, stepMeter, type MeterState } from '../../views/meter-state'
import { stepReadingOf } from '../../views/step-reading'
import type { StepInput } from '../types'

export const initial: MeterState = initialMeterState

export const step = (state: MeterState, input: StepInput): MeterState => {
  if (!input.visible) return state
  const { event } = input
  if (event.type !== 'history-summarised') return stepMeter(state, event)
  const window = stepReadingOf(event)?.contextWindow ?? state.window
  return { ...state, window, summaryAfterReading: true }
}
