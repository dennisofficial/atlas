export { asAiSdkAgent, type AtlasAiSdkAgent } from './vercel'
export {
  restoreChat,
  type RestoredChat,
  type RestoreChatOptions,
  type RestoredToolInput,
} from './vercel/chat'
/** Turn live, stored or remote agent events into AI SDK UI message chunks, or one Response. */
export {
  liveEvents,
  toUIMessageStream,
  uiMessageStreamResponse,
  type LiveEventsOptions,
  type StreamedUserMessage,
  type UiEvent,
  type UiStreamOptions,
  type UiStreamSource,
  type UserMessagePart,
} from './vercel/ui-stream'
/** Read stored or live events into the final UI messages, for a server render. */
export { uiMessagesOf } from './vercel/messages'
/** Resume a store-backed UI stream at the position of a message the page already has. */
export {
  resumableUIMessageStream,
  resumableUIMessageStreamResponse,
  resumeFromOf,
  resumePointOf,
  type ResumableUiChunk,
  type ResumableUiSource,
  type ResumableUiStreamOptions,
  type ResumePoint,
  type ResumeToken,
} from './vercel/resume-stream'
/** The token on every frame: its message's chunk position, its snapshot row and the projection hash. */
export {
  parseResumeToken,
  projectionFingerprintOf,
  resumeTokenOf,
  type ParsedResumeToken,
} from './vercel/resume-token'
/** Withhold, summarise or keep sensitive fields before events leave the process. */
export {
  applyEventPolicy,
  applyEventPolicyToEvents,
  applyEventPolicyToRows,
  eventPolicyMarkOf,
  WITHHELD_ERROR_TEXT,
  type EventPolicy,
  type EventPolicyField,
  type EventPolicyMark,
} from './event-policy'
/** Rewrite secrets before they reach the store, the UI or the wire. */
export {
  noRedaction,
  redactSecrets,
  redactValues,
  SECRET_PATTERNS,
  type Redact,
  type RedactContext,
  type RedactKind,
  type RedactSecretsOptions,
  type SecretPattern,
} from './redact'
export * from './lifecycle'
export {
  EToolApproval,
  SdkApprovalError,
  type ApprovalAnswer,
  type ToolApproval,
  type ToolApprovalRequest,
} from './approvals'
export {
  EStopReason,
  FINAL_ANSWER_TOOL_NAME,
  SdkOutputError,
  SdkCostUnknownError,
  type ControlOptions,
  type ControlState,
  type OutputRejection,
  type OutputValidator,
  type StopReason,
} from './controls'
export {
  EActivityKind,
  SdkModelTimeoutError,
  type ActivityListener,
  type AgentActivity,
} from './activity'
export {
  DefaultCompaction,
  type CompactionOptions,
} from './compaction/default-compaction'
export { DEFAULT_COMPACTION, type CompactionSettings } from '@dltech/atlas-core'
export { sqliteRuntime, postgresRuntime, type PostgresPool } from './runtime/backends'
export * from './runtime'

/** One event from the agent: a step event, a record `event`, or a `turn-end`. */
export type { AgentEvent, AgentEventOf } from './events'
/** The store the agent reads and appends thread rows to. */
export type { EventStore, StoredEvent } from './store'
/** Keep the thread in memory, or in one JSONL file per thread. */
export { fileStore, inMemoryStore } from './store'
/** A plugin appended an event type that no plugin declares, or a member needs the daemon. */
export { SdkEventNotDeclaredError, SdkInputError, SdkUnsupportedError } from './errors'
/** Build a plugin with the unused slots filled from `tools`, `hooks`, `prompts` and `events`. */
export { defineSdkPlugin, type SdkPluginArgs } from './define-plugin'
/** The agent handle, its options, and the model shapes it accepts. */
export type {
  Agent,
  CreateAgentOptions,
  ModelAnswer,
  ModelSource,
  SendInput,
  TurnResult,
} from './types'
/** The lane a `send` message is placed in: core's `ELane`, restricted to the four send lanes. */
export { ELane } from '@dltech/atlas-core'
export type { SendLane } from './lanes'
/** The `user-said` draft a `send` message becomes before the loop stores it. */
export { laneDraftOf } from './lanes'
/** A turn's tokens, and its dollars when the model bills or declares a price. */
export { ESpendSource, type TurnCost } from './spend-ledger'
/** Supplies compaction, and the loop dependency type that `overrides` picks from. */
export type { ContextRelief, TurnDeps } from '@dltech/atlas-agent'

/** The tool base classes, the effect and path-claim values, and the tool run and outcome types. */
export {
  SchemaTool,
  TAKES_NO_PATHS,
  EToolEffect,
  ToolDefinition,
  TOOL_SEARCH_NAME,
  type ToolRun,
  type ToolOutcome,
  type ToolDeclaration,
} from '@dltech/atlas-core'
/** The turn status values and the outcome that `send` resolves with. */
export { ETurnStatus, type TurnOutcome } from '@dltech/atlas-agent'
/** Build a full plugin with every slot; the SDK runs only its pod slot. */
export { definePlugin, type Plugin } from '@dltech/atlas-plugin-sdk'
/** The hook stage that a plugin hook names in its `order.stage`. */
export { EStage } from '@dltech/atlas-core'
/** Add prompt text to every turn: subclass it with an `id` and `text`, then pass an instance in a plugin's `prompts`. */
export { PromptFragment, type PromptContext } from '@dltech/atlas-core'
/** Implement a model backend: subclass it with an `identity` and a `step` that returns a `ModelStepResult`. */
export {
  ModelPort,
  EFinishReason,
  type ModelStepResult,
  type ProviderIdentity,
  type Assembled,
} from '@dltech/atlas-core'

export { webPlugin } from './define-plugin'
export * from './coding-plugins'

/** Typed tool parts, one-line titles, group summaries and parsed diffs for a tool-call UI. */
export {
  EUnifiedDiffLine,
  isToolEvent,
  isToolFailure,
  isToolPart,
  parseUnifiedDiff,
  toolEventOf,
  toolGroupSummaryOf,
  toolTitleOf,
  type AgentSpawnInput,
  type AnyToolEventOf,
  type BashInput,
  type EditInput,
  type FinalAnswerInput,
  type GlobInput,
  type GrepInput,
  type MultiEditInput,
  type ReadInput,
  type ToolApprovalPart,
  type ToolCalledOf,
  type ToolEventOf,
  type ToolFailureOf,
  type ToolInputOf,
  type ToolName,
  type ToolOutputOf,
  type ToolPartOf,
  type ToolResultOf,
  type ToolTypes,
  type UnifiedDiffHunk,
  type UnifiedDiffLine,
  type UnifiedDiffLineKind,
  type WebFetchInput,
  type WebSearchInput,
  type WrappedToolEventOf,
  type WriteInput,
} from './tool-parts'

/** Build an agent from the options and load its thread from the store. */
export { createAgent } from './create-agent'

/** Build an AI SDK model from an artifact worker's declared provider credential env value. */
export { artifactModel, type ArtifactModelArgs } from './artifact-model'
