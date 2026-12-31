'use client'

import { useMemo, useState } from 'react'
import { toast } from 'sonner'

import type { AgentModel } from '@dltech/atlas-core'
import type { SessionContextModel } from '@dltech/atlas-session-details'
import { PromptControls } from '@dltech/atlas-ui/ai/prompt-controls'
import { readingClasses } from '@dltech/atlas-ui/tokens'

import { messageOf } from '@/features/threads/data/message-of'
import type { ModelSelection } from '@/features/threads/data/model-selection'
import { useModelPicker } from '@/features/threads/data/use-model-picker'
import { ModelPickerControls } from '@/features/threads/model-picker'

import { sessionsApi } from '../data/sessions-api'
import { SessionContext } from '../session-context'
import { agentModelCommandOf, agentPickOf, recordedMatches } from './agent-model'

function AgentModelPicker({
  sessionId,
  agentId,
  model,
}: {
  sessionId: string
  agentId: string
  model: AgentModel
}) {
  const currentIds = useMemo(() => [model.ref], [model.ref])
  const picker = useModelPicker({ currentIds })
  const [chosen, setChosen] = useState<ModelSelection | null>(null)
  if (chosen !== null && recordedMatches({ recorded: model, chosen })) setChosen(null)
  const { selection, effortKnown } = agentPickOf({ recorded: model, chosen })

  const handleSelectionChange = (next: ModelSelection) => {
    setChosen(next)
    sessionsApi
      .command(agentModelCommandOf({ sessionId, agentId, selection: next }))
      .catch((failure: unknown) => {
        setChosen((current) => (current === next ? null : current))
        toast.error(messageOf(failure))
      })
  }

  return (
    <ModelPickerControls
      picker={picker}
      selection={selection}
      effortKnown={effortKnown}
      placeholder={model.label}
      onSelectionChange={handleSelectionChange}
    />
  )
}

export function AgentComposer({
  sessionId,
  agentId,
  model,
  context,
}: {
  sessionId: string
  agentId: string
  model: AgentModel | undefined
  context: SessionContextModel | null
}) {
  if (model === undefined && context === null) return null
  return (
    <div
      data-agent-composer
      className={`mx-auto w-full ${readingClasses.measure} shrink-0 px-4 pb-[max(1rem,var(--safe-area-bottom))]`}
    >
      <PromptControls label="Sub-agent model and context">
        {model === undefined ? null : (
          <AgentModelPicker key={agentId} sessionId={sessionId} agentId={agentId} model={model} />
        )}
        <span aria-hidden className="flex-1" />
        <SessionContext context={context} spend={null} />
      </PromptControls>
    </div>
  )
}
