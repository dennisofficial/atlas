import type { ApiClient } from '@dltech/atlas-api-router'

import { type IModelOption, type IModelSelection } from '../../composer/model-options'
import { useModels } from '../../composer/use-models'
import { choiceOfSessionRows, modelSetArgsOf, selectionOfSessionRows } from './session-commands'
import { useOptimisticModelPick } from './use-optimistic-model-pick'
import { useSessionRows } from './use-session-rows'

export type SessionModelChoice = {
  models: readonly IModelOption[]
  selection: IModelSelection | null
  pinnedRef: string | null
  onSelect: (selection: IModelSelection) => Promise<boolean>
}

export const useSessionModelChoice = (args: {
  api: ApiClient | undefined
  sessionId: string
}): SessionModelChoice => {
  const { models } = useModels()
  const rows = useSessionRows()
  const { api, sessionId } = args
  const pick = useOptimisticModelPick({
    send:
      api === undefined
        ? undefined
        : (selection) =>
            api.sessions.command.mutate({
              sessionId,
              name: 'model-set',
              args: modelSetArgsOf(selection),
            }),
  })
  const pinnedRef = choiceOfSessionRows(rows ?? [], sessionId)?.ref ?? null

  return {
    models,
    selection: pick.chosen ?? selectionOfSessionRows({ models, rows, sessionId }),
    pinnedRef,
    onSelect: pick.onSelect,
  }
}
