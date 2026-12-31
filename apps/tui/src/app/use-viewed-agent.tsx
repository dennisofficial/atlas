import type { KeyEvent } from '@opentui/core'
import React, { useEffect } from 'react'

import type { CrewRow } from '@dltech/atlas-plugin-crew/client'

import { AgentTranscriptScreen } from './agent-transcript'
import { problemOf } from './app-next-support'
import type { ChatScreenHostProps } from './chat-screen-host-props'
import { useAgentMessage } from './use-agent-message'
import { useAgentModel } from './use-agent-model'
import type { CrewControl } from './use-crew'

export function useViewedAgent(args: {
  props: ChatScreenHostProps
  crew: CrewControl
  records: readonly CrewRow[]
  onSay: (sent: { agentId: string; text: string }) => void
}): { handleKey: (key: KeyEvent) => boolean; screen: React.ReactNode | null } {
  const { props, crew } = args
  const { viewing } = crew
  const { onViewedAgent } = props

  const message = useAgentMessage({
    viewing,
    suspended: props.choosingModel,
    onSay: args.onSay,
  })
  const model = useAgentModel({
    api: props.client.api,
    sessionId: props.sessionId,
    viewing,
    crew: args.records,
    onProblem: problemOf,
  })

  useEffect(() => {
    onViewedAgent(model.target)
    return () => onViewedAgent(null)
  }, [model.target, onViewedAgent])

  const screen =
    viewing === null ? null : (
      <AgentTranscriptScreen
        key={viewing}
        client={props.client}
        sessionId={props.sessionId}
        agentId={viewing}
        name={crew.rows.find((row) => row.id === viewing)?.name ?? viewing}
        model={model.shown}
        width={props.width}
        cwd={props.cwd}
        now={props.now}
        backLabel={crew.backLabel}
        message={message.message}
        onBack={props.onBack}
        onOpenAgent={crew.handleSelect}
      />
    )

  return { handleKey: message.handleKey, screen }
}
