import type { Event } from '@dltech/atlas-core'

import type { AgentFinish } from './inbox-endings'

export type AgentEvent = Extract<
  Event,
  {
    type:
      | 'agent-spawned'
      | 'agent-restarted'
      | 'agent-ended'
      | 'agent-reported'
      | 'agent-files-changed'
      | 'agent-model-set'
  }
>

export type AgentStep = AgentEvent | AgentFinish

const isAgentEvent = (event: Event): event is AgentEvent =>
  event.type === 'agent-spawned' ||
  event.type === 'agent-restarted' ||
  event.type === 'agent-ended' ||
  event.type === 'agent-files-changed' ||
  event.type === 'agent-model-set' ||
  event.type === 'agent-reported'

const lifecycleKeyOf = (event: Event): string => `${event.type}:${String(event.id)}`

export const mergedLifecycleOf = (args: {
  events: readonly Event[]
  lifecycle: readonly Event[]
  finishes: readonly AgentFinish[]
}): AgentStep[] => {
  const seen = new Set<string>()
  const merged: AgentStep[] = [...args.finishes]
  for (const source of [args.events, args.lifecycle]) {
    for (const event of source) {
      if (!isAgentEvent(event)) continue
      const key = lifecycleKeyOf(event)
      if (seen.has(key)) continue
      seen.add(key)
      merged.push(event)
    }
  }
  return merged.sort((left, right) => left.seq - right.seq)
}
