import type { ChunkFilter, ModelPort, RecordEvent, ToolDefinition } from '@dltech/atlas-core'
import type {
  ApplyLoopCut,
  ContextRelief,
  LoopWatch,
  NormalizeFailure,
  RetryDeps,
  TurnLedgerDeps,
  TurnOutcome,
} from '@dltech/atlas-agent'
import type { LogPort, TracePort } from '@dltech/atlas-observability'
import type { CreateAgentModelArgs } from '@dltech/atlas-model-runtime'
import type { Plugin } from '@dltech/atlas-plugin-sdk'

import type { AuthSource, ModelAuth, OauthToken, ProviderAuth, ProviderId } from './auth'
import type { AgentEvent, AgentEventOf, EAgentEvent } from './events'
import type { EventStore } from './store'

export type { AuthSource, ModelAuth, OauthToken, ProviderAuth, ProviderId }

export type ModelOptions = Omit<CreateAgentModelArgs, 'apiKey' | 'credentials'>

export type ModelAnswer = ModelOptions | ModelPort

export type ModelSource = ModelAnswer | (() => ModelAnswer | Promise<ModelAnswer>)

export type SdkOverrides = Partial<{
  retry: RetryDeps
  normalizeFailure: NormalizeFailure
  watchLoop: LoopWatch
  applyLoopCut: ApplyLoopCut
  onChunk: ChunkFilter
  spend: TurnLedgerDeps
  trace: TracePort
  logPort: LogPort
}>

export type CreateAgentOptions = {
  model: ModelSource
  auth?: AuthSource | undefined
  systemPrompt?: string | undefined
  tools?: readonly ToolDefinition[] | undefined
  plugins?: readonly Plugin[] | undefined
  store?: EventStore | undefined
  threadId?: string | undefined
  contextRelief?: ContextRelief | undefined
  overrides?: SdkOverrides | undefined
  cwd?: string | undefined
}

export type Agent = {
  send(input: string | { text: string }): Promise<TurnOutcome>
  interrupt(): void
  on<K extends EAgentEvent>(kind: K, listener: (event: AgentEventOf<K>) => void): () => void
  events(): AsyncIterable<AgentEvent>
  history(): Promise<readonly RecordEvent[]>
  lastText(): Promise<string | undefined>
}
