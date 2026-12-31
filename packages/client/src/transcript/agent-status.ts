import {
  agentFailureOf,
  type AgentModel,
  type EventBody,
  type RecordEvent,
} from '@dltech/atlas-core'

export type AgentState = {
  agentId: string
  agentType: string
  intent: string
  running: boolean
  failure: string | undefined
  model?: AgentModel | undefined
}

const endingOf = (event: RecordEvent): Extract<EventBody, { type: 'agent-ended' }> | undefined => {
  const body = event.type === 'input-posted' ? event.event : event
  return body?.type === 'agent-ended' ? body : undefined
}

export const agentsOf = (args: {
  events: readonly RecordEvent[]
}): ReadonlyMap<string, AgentState> => {
  const agents = new Map<string, AgentState>()

  for (const event of args.events) {
    if (event.type === 'agent-model-set') {
      const known = agents.get(event.agentId)
      if (known !== undefined) agents.set(event.agentId, { ...known, model: event.model })
      continue
    }
    if (event.type === 'agent-spawned' || event.type === 'agent-restarted') {
      const model = event.type === 'agent-spawned' ? event.model : agents.get(event.agentId)?.model
      agents.set(event.agentId, {
        agentId: event.agentId,
        agentType: event.agentType,
        intent: event.intent,
        running: true,
        failure: undefined,
        ...(model === undefined ? {} : { model }),
      })
      continue
    }
    const ending = endingOf(event)
    if (ending === undefined) continue
    const known = agents.get(ending.agentId)
    agents.set(ending.agentId, {
      agentId: ending.agentId,
      agentType: known?.agentType ?? ending.agentType,
      intent: known?.intent ?? ending.intent,
      running: false,
      failure: agentFailureOf({ status: ending.status, failureCause: ending.failureCause }),
      ...(known?.model === undefined ? {} : { model: known.model }),
    })
  }

  return agents
}

export const agentOf = (args: {
  events: readonly RecordEvent[]
  agentId: string
}): AgentState | undefined => agentsOf({ events: args.events }).get(args.agentId)

export const agentLabelOf = (agent: AgentState | undefined): string => {
  if (agent === undefined) return 'Sub-agent'
  if (agent.intent.trim().length > 0) return agent.intent
  if (agent.agentType.trim().length > 0) return agent.agentType
  return 'Sub-agent'
}
