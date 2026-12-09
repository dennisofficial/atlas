import type { RoutineModelChoice } from '@dltech/atlas-client/routines'

import {
  defaultModelIdOf,
  type IModelOption,
  type IModelSelection,
  knownEffortOf,
  selectionOf,
} from '../../composer/model-options'

export const routineModelChoiceOf = (selection: IModelSelection): RoutineModelChoice => ({
  id: selection.model.id,
  effort: selection.effort,
  fast: selection.fast,
})

export const modelSelectionOfChoice = ({
  models,
  choice,
}: {
  models: readonly IModelOption[]
  choice: RoutineModelChoice
}): IModelSelection | null =>
  selectionOf({
    models,
    modelId: choice.id === '' ? null : choice.id,
    effort: choice.effort === '' ? null : choice.effort,
    fast: choice.fast,
  })

export const personalModelChoiceOf = ({
  models,
  personalId,
  personalEffort,
  personalFast,
}: {
  models: readonly IModelOption[]
  personalId: string
  personalEffort: string
  personalFast: boolean
}): RoutineModelChoice | null => {
  const selection = selectionOf({
    models,
    modelId: defaultModelIdOf({ models, personalId }),
    effort: knownEffortOf(personalEffort),
    fast: personalFast,
  })
  return selection === null ? null : routineModelChoiceOf(selection)
}
