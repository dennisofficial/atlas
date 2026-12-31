import type { ApiClient } from '@dltech/atlas-api-router'
import type { AgentModel } from '@dltech/atlas-core'
import { agentModelSet } from '@dltech/atlas-plugin-crew/core'
import { useEffect } from 'react'

import { useModels } from '../../composer/use-models'
import {
  agentModelSetArgsOf,
  isRecordedSelection,
  isTuningKnown,
  recordedSelectionOf,
} from './agent-model-choice'
import { useOptimisticModelPick } from './use-optimistic-model-pick'
import type { SessionModelChoice } from './use-session-model-choice'

export const AGENT_MODEL_FAILURE = 'The model could not be changed.'

export type AgentModelChoice = SessionModelChoice & {
  label: string
  tunable: boolean
}

export const useAgentModelChoice = (args: {
  api: ApiClient | undefined
  sessionId: string
  agentId: string
  recorded: AgentModel | undefined
  onNotice: (notice: string | undefined) => void
}): AgentModelChoice | undefined => {
  const { api, sessionId, agentId, recorded, onNotice } = args
  const { models } = useModels()
  const pick = useOptimisticModelPick({
    send:
      api === undefined
        ? undefined
        : async (selection) =>
            api.sessions.command.mutate({
              sessionId,
              name: agentModelSet.spec.name,
              args: agentModelSetArgsOf({ agentId, selection }),
            }),
    onSent: () => onNotice(undefined),
    onFailed: () => onNotice(AGENT_MODEL_FAILURE),
  })
  const { chosen, drop } = pick
  const settled = chosen !== undefined && isRecordedSelection({ recorded, selection: chosen })

  useEffect(() => {
    if (settled) drop()
  }, [settled, drop])

  if (recorded === undefined) return undefined
  return {
    models,
    selection: chosen ?? recordedSelectionOf({ models, recorded }),
    pinnedRef: recorded.ref,
    onSelect: pick.onSelect,
    label: recorded.label,
    tunable: isTuningKnown({ recorded, chosen }),
  }
}
