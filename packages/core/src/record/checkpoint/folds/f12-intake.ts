import type { StepInput } from '../types'
import { isCached } from '../types'

export type IntakeFold = { appliedRewindTargets: readonly number[] }

export const initial: IntakeFold = { appliedRewindTargets: [] }

export const step = (fold: IntakeFold, input: StepInput): IntakeFold => {
  if (!isCached(input) || input.event.type !== 'history-rewound') return fold
  const target = input.event.toSeq + 1
  if (fold.appliedRewindTargets.includes(target)) return fold
  return { appliedRewindTargets: [...fold.appliedRewindTargets, target] }
}
