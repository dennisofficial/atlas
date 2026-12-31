import type { AgentModel } from '@dltech/atlas-core'
import { type AgentModelSetArgs, agentModelSetArgs } from '@dltech/atlas-plugin-crew/core'

import { type IModelOption, type IModelSelection, selectionOf } from '../../composer/model-options'
import { modelSetArgsOf } from './session-commands'

export const agentModelSetArgsOf = (args: {
  agentId: string
  selection: IModelSelection
}): AgentModelSetArgs =>
  agentModelSetArgs.parse({ agentId: args.agentId, ...modelSetArgsOf(args.selection) })

export const recordedSelectionOf = (args: {
  models: readonly IModelOption[]
  recorded: AgentModel
}): IModelSelection | null =>
  selectionOf({
    models: args.models,
    modelId: args.recorded.ref,
    effort: args.recorded.effort ?? null,
    fast: args.recorded.fast ?? false,
  })

export const isRecordedSelection = (args: {
  recorded: AgentModel | undefined
  selection: IModelSelection
}): boolean =>
  args.recorded !== undefined &&
  args.recorded.ref === args.selection.model.id &&
  args.recorded.effort === args.selection.effort &&
  (args.recorded.fast ?? false) === args.selection.fast

export const isTuningKnown = (args: {
  recorded: AgentModel
  chosen: IModelSelection | undefined
}): boolean => args.chosen !== undefined || args.recorded.effort !== undefined
