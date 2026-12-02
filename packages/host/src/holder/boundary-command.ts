import type { LoopState } from '@dltech/atlas-core'

import { ETextPlan, type TextPlan } from './text-command'

export const noUnansweredCallOf = (state: Pick<LoopState, 'pending'>): boolean =>
  state.pending.length === 0

export const planAtStepBoundary = (plan: TextPlan): boolean =>
  plan.kind === ETextPlan.Command && plan.command.spec.atStepBoundary === true
