import { isDurable } from '../../durability'
import { initialStatusFacts, stepStatusFacts, type StatusFacts } from '../../views/status-facts'
import type { StepInput } from '../types'

export const initial: StatusFacts = initialStatusFacts

export const step = (facts: StatusFacts, input: StepInput): StatusFacts =>
  isDurable(input.event.type) || input.visible ? stepStatusFacts(facts, input.event) : facts
