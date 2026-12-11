import type { LanguageModelV4 } from '@ai-sdk/provider'
import { saidBody, type ModelPort, type RecordEvent, type ToolDefinition } from '@dltech/atlas-core'
import type { ContextRelief, TurnDeps, TurnOutcome } from '@dltech/atlas-agent'
import type { CreateAgentModelArgs } from '@dltech/atlas-model-runtime'
import type { Plugin } from '@dltech/atlas-plugin-sdk'

import type { AgentEvent, AgentEventOf } from './events'
import type { AnalyticsOption } from './analytics'
import type { EventStore } from './store'

export type ModelAnswer = CreateAgentModelArgs | LanguageModelV4 | ModelPort

export type ModelSource = ModelAnswer | (() => ModelAnswer | Promise<ModelAnswer>)

export type CreateAgentOptions = {
  model: ModelSource
  systemPrompt?: string | undefined
  tools?: readonly ToolDefinition[] | undefined
  plugins?: readonly Plugin[] | undefined
  store?: EventStore | undefined
  analytics?: AnalyticsOption | undefined
  threadId?: string | undefined
  contextRelief?: ContextRelief | undefined
  overrides?:
    | Partial<
        Pick<
          TurnDeps,
          | 'retry'
          | 'normalizeFailure'
          | 'watchLoop'
          | 'applyLoopCut'
          | 'onChunk'
          | 'spend'
          | 'trace'
          | 'logPort'
        >
      >
    | undefined
  cwd?: string | undefined
}

export type Agent = {
  send(input: string | Parameters<typeof saidBody>[0]): Promise<TurnOutcome>
  interrupt(): void
  on<K extends AgentEvent['type']>(kind: K, listener: (event: AgentEventOf<K>) => void): () => void
  events(): AsyncIterable<AgentEvent>
  history(): Promise<readonly RecordEvent[]>
  lastText(): Promise<string | undefined>
}
