import type { AgentModel } from '@dltech/atlas-core'
import { agentModelSet } from '@dltech/atlas-plugin-crew/core'
import type { SessionCommandInput } from '@dltech/atlas-protocol'

import {
  createFieldsOf,
  existingSelectionOf,
  type ModelSelection,
} from '@/features/threads/data/model-selection'

export type AgentPick = { selection: ModelSelection; effortKnown: boolean }

const recordedPickOf = (model: AgentModel): AgentPick => ({
  selection: existingSelectionOf({ ...model, effort: model.effort ?? '' }),
  effortKnown: model.effort !== undefined,
})

export const sameSelection = (left: ModelSelection, right: ModelSelection): boolean =>
  left.id === right.id && left.effort === right.effort && left.fast === right.fast

export const agentPickOf = (args: {
  recorded: AgentModel
  chosen: ModelSelection | null
}): AgentPick =>
  args.chosen === null
    ? recordedPickOf(args.recorded)
    : { selection: args.chosen, effortKnown: true }

export const recordedMatches = (args: {
  recorded: AgentModel
  chosen: ModelSelection
}): boolean => {
  const { selection, effortKnown } = recordedPickOf(args.recorded)
  return effortKnown && sameSelection(selection, args.chosen)
}

export const agentModelCommandOf = (args: {
  sessionId: string
  agentId: string
  selection: ModelSelection
}): SessionCommandInput => ({
  sessionId: args.sessionId,
  name: agentModelSet.spec.name,
  args: { agentId: args.agentId, ...createFieldsOf(args.selection) },
})
