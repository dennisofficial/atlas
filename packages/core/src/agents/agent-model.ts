import { z } from 'zod'

import type { ModelChoice } from '../models/choice/resolve-choice'
import { EEffort } from '../models/effort-ladder'
import { parseRef, refKey } from '../models/ref'

export type AgentModel = {
  ref: string
  label: string
  effort?: EEffort | undefined
  fast?: boolean | undefined
}

export const agentModelSchema = z.object({
  ref: z.string(),
  label: z.string(),
  effort: z.enum(EEffort).optional(),
  fast: z.boolean().optional(),
})

export const agentModelOf = (args: { choice: ModelChoice; label: string }): AgentModel => ({
  ref: refKey(args.choice.ref),
  label: args.label,
  effort: args.choice.effort,
  fast: args.choice.fast,
})

export const agentChoiceOf = (model: AgentModel | undefined): ModelChoice | undefined => {
  if (model?.effort === undefined) return undefined
  const ref = parseRef(model.ref)
  return ref === undefined ? undefined : { ref, effort: model.effort, fast: model.fast ?? false }
}

export const sameModelChoice = (left: ModelChoice, right: ModelChoice): boolean =>
  refKey(left.ref) === refKey(right.ref) && left.effort === right.effort && left.fast === right.fast
