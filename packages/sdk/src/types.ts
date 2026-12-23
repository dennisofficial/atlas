import type { LanguageModelV4 } from '@ai-sdk/provider'
import type { TelemetryOptions, ToolSet } from 'ai'
import {
  saidBody,
  type ModelPort,
  type ProviderOptions,
  type RecordEvent,
  type ToolDefinition,
} from '@dltech/atlas-core'
import type { ContextRelief, TurnDeps, TurnOutcome } from '@dltech/atlas-agent'
import type { OutputValidator } from './controls'
import type { CompactionOptions } from './compaction/default-compaction'
import type { Plugin } from '@dltech/atlas-plugin-sdk'
import type { z } from 'zod'

import type { ApprovalAnswer, ToolApproval } from './approvals'
import type { ActivityListener } from './activity'
import type { ControlOptions, StopReason } from './controls'
import type { AgentRuntime } from './runtime'
import type { AgentStatus } from './lifecycle'
import type { AgentEvent, AgentEventOf } from './events'
import type { AnalyticsOption } from './analytics'
import type { Redact } from './redact'
import type { SendLane } from './lanes'
import type { TurnCost } from './spend-ledger'
import type { EventStore } from './store'
import type { SandboxProvider, SandboxSession, SandboxStateStore } from './sandbox/types'

export type ModelAnswer = LanguageModelV4 | ModelPort

/** A model, a gateway model id such as `anthropic/claude-opus-4.5`, or a function that returns one. */
export type ModelSource =
  | ModelAnswer
  | string
  | (() => ModelAnswer | string | Promise<ModelAnswer | string>)

/** A `send` message: plain text, or an object that names its lane and the text. */
export type SendInput =
  | string
  | (Parameters<typeof saidBody>[0] & { lane?: SendLane | undefined; from?: string | undefined })

/** The turn outcome plus the final assistant text and the spend of the whole turn, absent only when no model call happened. */
export type TurnResult<T = unknown> = TurnOutcome & {
  text: string | undefined
  spend: TurnCost | undefined
  output?: T | undefined
  stopReason?: StopReason | undefined
}

export type CreateAgentOptions<T = unknown> = ControlOptions & {
  /** The shape of the turn's result. The model ends the turn by calling the finish tool. */
  output?: z.ZodType<T> | undefined
  /** How many times the turn asks again when the model ends it without a valid result. */
  outputRetries?: number | undefined
  /** Rejects a result that passes the schema but not your own rules. Return a reason to try again. */
  outputValidate?: OutputValidator<T> | undefined
  runtime?: AgentRuntime | undefined
  toolApproval?: ToolApproval | undefined
  /** The model, a gateway model id, or a function that returns one before every step. */
  model: ModelSource
  /** The system prompt placed before the thread. */
  systemPrompt?: string | undefined
  /** The tools the model can call: an AI SDK `ToolSet`, or `ToolDefinition` classes. */
  tools?: ToolSet | readonly ToolDefinition[] | undefined
  /** The plugins that add tools, hooks, prompts and events. */
  plugins?: readonly Plugin[] | undefined
  /** The thread store. Defaults to an in-memory store. */
  store?: EventStore | undefined
  /** Analytics control: `false`, a distinct id, or a custom sink. */
  analytics?: AnalyticsOption | undefined
  /** The thread id inside the store. Defaults to `main`. */
  threadId?: string | undefined
  /** Supplies compaction when the thread nears the context window. Replaces the default. */
  contextRelief?: ContextRelief | undefined
  /** Default compaction: `false` turns it off, or the settings tune it. */
  compaction?: false | CompactionOptions | undefined
  /** Replace individual loop dependencies. Each value wins over the default. */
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
  /** The working directory for the agent. Defaults to `process.cwd()`. */
  cwd?: string | undefined
  /** Provider options sent on every model call, for example gateway `user` and `tags`. */
  providerOptions?: ProviderOptions | undefined
  /** AI SDK telemetry settings, passed to every model call. With `redact`, inputs and outputs are not recorded. */
  telemetry?: TelemetryOptions | undefined
  /** GenAI spans for each turn, model call and tool call. On by default when `@opentelemetry/api` is installed. */
  otel?: false | { agentName?: string | undefined } | undefined
  /** Rewrite text, tool input and tool output before it reaches the store, the UI or the wire. */
  redact?: Redact | undefined
  /**
   * Runs bash and file tools and workspace reads through a sandbox. A provider is started lazily
   * and its state is stored in the thread log; a handle is used as given.
   */
  sandbox?: SandboxProvider | SandboxSession | undefined
  /** Overrides the provider's idle timeout. `false` never stops an idle sandbox. */
  sandboxIdleTimeoutMs?: number | false | undefined
  /** Where the sandbox state lives. Defaults to the thread log. */
  sandboxStateStore?: SandboxStateStore | undefined
  /** Called when a model call or a tool call starts, so a consumer can report what the agent is doing. */
  onActivity?: ActivityListener | undefined
}

export type Agent<T = unknown> = {
  /** The thread this agent drives, when it was built by `createAgent`. */
  readonly threadId?: string | undefined
  status(): Promise<AgentStatus>
  snapshot?(): Promise<{ status: AgentStatus; rows: readonly RecordEvent[] }>
  pause(): Promise<AgentStatus>
  stop(): Promise<AgentStatus>
  /** Stop the agent and end its sandbox session, calling the provider's `onSessionEnd`. */
  close?(): Promise<AgentStatus>
  resume(): Promise<TurnResult<T>>
  enqueue(input: SendInput, options?: { idempotencyKey?: string | undefined }): Promise<number>
  respondToApproval(answer: ApprovalAnswer): Promise<TurnResult<T>>
  /** Run a turn when idle, or steer the running turn at its next step. */
  send(input: SendInput): Promise<TurnResult<T>>
  /** Abort the running turn and resolve its `send` with the interrupted outcome. */
  interrupt(): void
  /** Subscribe to one event kind and return an unsubscribe function. */
  on<K extends AgentEvent['type']>(kind: K, listener: (event: AgentEventOf<K>) => void): () => void
  /** Read the live event stream. It never ends on its own. */
  events(): AsyncIterable<AgentEvent>
  /** Read the stored record of the thread: the whole suffix past `after`, however many pages it takes. */
  history(options?: { after?: number | undefined }): Promise<readonly RecordEvent[]>
  /** Read the text of the last assistant message, or `undefined`. */
  lastText(): Promise<string | undefined>
  /** The redactor the agent was built with, if any. */
  readonly redact?: Redact | undefined
  /** The runtime the agent was built with, if any. */
  readonly runtime?: AgentRuntime | undefined
}
