import type { Event, ModelPort, ToolDefinition } from '@dltech/atlas-core'
import type { ContextRelief, TurnOutcome } from '@dltech/atlas-agent'
import type { CreateAgentModelArgs } from '@dltech/atlas-model-runtime'
import type { Plugin } from '@dltech/atlas-plugin-sdk'

import type { AgentEvent, AgentEventOf, EAgentEvent } from './events'
import type { EventStore } from './store'

export type ModelOptions = CreateAgentModelArgs

export type CreateAgentOptions = {
  model: ModelOptions | ModelPort
  systemPrompt?: string | undefined
  tools?: readonly ToolDefinition[] | undefined
  plugins?: readonly Plugin[] | undefined
  store?: EventStore | undefined
  threadId?: string | undefined
  contextRelief?: ContextRelief | undefined
  cwd?: string | undefined
}

export type Agent = {
  send(input: string | { text: string }): Promise<TurnOutcome>
  interrupt(): void
  on<K extends EAgentEvent>(kind: K, listener: (event: AgentEventOf<K>) => void): () => void
  events(): AsyncIterable<AgentEvent>
  history(): Promise<readonly Event[]>
}
