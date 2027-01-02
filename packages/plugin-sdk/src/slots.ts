import type { TranscriptEntryFold } from '@dltech/atlas-client/transcript'
import type { CommandHandler, ControlCommandHandler } from '@dltech/atlas-commands'
import { EClassifierFault, type EDefinitionOrigin } from '@dltech/atlas-core'
import type {
  ClassifierOutcome,
  ClassifierPort,
  ClassifierStatus,
  EDaemonAnswer,
  EventBody,
  EventDraft,
  HookRegistrations,
  JsonValue,
  PluginEventBody,
  PromptFragment,
  RecordBody,
  ToolDefinition,
  RecordEvent,
} from '@dltech/atlas-core'
import type { AppendHook, ControlPlane } from '@dltech/atlas-control'
import type { CallOp, CallResult, DaemonEventFrame, LiveFrame } from '@dltech/atlas-protocol'

import type { PodAnalytics } from './analytics'
import type { PodArtifacts } from './artifacts'
import type { PodBacklog } from './backlog'
import type { PodBot } from './bot'
import type { PodCrew } from './crew'
import { MacOfflineError, type PodMcpProxyChannel, type PodMcpProxyTransport } from './mcp-proxy'
import type { PodMemory } from './memory'
import type { PodMessages } from './messages'
import type { PodModelCalls } from './model-calls'
import type { ECloudSetting, PodResource, PodResources } from './resources'
import type { PodRoutines } from './routines'
import type { PodRuntimeScope } from './runtime-scope'
import type { PodSessions } from './sessions'
import type { PodSubscriptions } from './subscriptions'
import type { PodWorktrees } from './worktrees'

export { EMPTY_MODEL_CALLS, modelCallsOf, type PodModelCalls } from './model-calls'
export type { PodCrew, SubagentSaid, SubagentSnapshot, SubagentWorktree } from './crew'
export type {
  PodSessions,
  SessionArchive,
  SessionBrief,
  SessionProject,
  SessionRoster,
  SpawnedSession,
} from './sessions'
export type { SpawnFile } from '@dltech/atlas-core'
export { EMPTY_SESSIONS } from './sessions'
export { EMPTY_MESSAGES, PARENT_ADDRESS } from './messages'
export type { MessageSent, PodMessages } from './messages'
export { EMPTY_WORKTREES } from './worktrees'
export type {
  PodWorktrees,
  WorktreeEntryInfo,
  WorktreeListing,
  WorktreeRecord,
  WorktreeRemoval,
  WorktreeState,
  WorktreeUnpushed,
} from './worktrees'
export { EMPTY_ARTIFACTS } from './artifacts'
export type {
  PodArtifact,
  PodArtifactCommit,
  PodArtifactData,
  PodArtifactDataEntry,
  PodArtifactFile,
  PodArtifactPublish,
  PodArtifacts,
  PodArtifactUpload,
} from './artifacts'
export { EBacklogRoutineWord, EMPTY_BACKLOG } from './backlog'
export type {
  PodBacklog,
  PodBacklogAddInput,
  PodBacklogAskInput,
  PodBacklogClaimInput,
  PodBacklogList,
  PodBacklogListInput,
  PodBacklogReleaseInput,
  PodBacklogScope,
  PodBacklogUpdateInput,
} from './backlog'
export { EMPTY_ROUTINES } from './routines'
export type { PodRoutineFolder, PodRoutineInput, PodRoutines } from './routines'
export { EMPTY_FACTORY } from './factory'
export type {
  PodFactory,
  PodFactoryAddJobInput,
  PodFactoryChangeInput,
  PodFactoryTurnOnInput,
} from './factory'
export { EMPTY_ROUTINE_KPIS } from './routine-kpis'
export type {
  PodRoutineKpiChangeInput,
  PodRoutineKpiDefineInput,
  PodRoutineKpiRecordInput,
  PodRoutineKpiRemoval,
  PodRoutineKpiRemoveInput,
  PodRoutineKpis,
  PodRoutineKpiTarget,
} from './routine-kpis'
export { EMPTY_SUBSCRIPTIONS } from './subscriptions'
export type {
  PodSubscribeArgs,
  PodSubscriptionLease,
  PodSubscriptions,
} from './subscriptions'
export type {
  MemoryAddress,
  MemoryEntry,
  MemoryKind,
  MemoryScope,
  MemorySnapshot,
  MemorySummary,
  PodMemory,
} from './memory'

export type PodGateway = {
  apiKey(): Promise<string | undefined>
  imageModel(): Promise<string | undefined>
}

export type McpSignInBegin =
  | { ok: true; url: string; expiresAt?: string | undefined }
  | { ok: false; reason: string }

export enum EMcpToken {
  Granted = 'granted',
  SignIn = 'sign-in',
  Refused = 'refused',
  Unavailable = 'unavailable',
}

export type McpToken =
  | { kind: EMcpToken.Granted; accessToken: string }
  | { kind: EMcpToken.SignIn }
  | { kind: EMcpToken.Refused; reason: string }
  | { kind: EMcpToken.Unavailable; reason: string }

export type PodMcpIconRef = {
  src: string
  mimeType?: string | undefined
  sizes?: readonly string[] | undefined
  theme?: 'light' | 'dark' | undefined
}

export type PodMcpServerInfo = {
  name?: string | undefined
  title?: string | undefined
  websiteUrl?: string | undefined
  icons?: readonly PodMcpIconRef[] | undefined
}

export type PodMcpIcon = {
  light?: string | undefined
  dark?: string | undefined
  lightEdge?: boolean | undefined
  darkEdge?: boolean | undefined
}

export type PodMcpTaskStart = {
  threadId: string
  toolCallId: string
  server: string
  serverUrl: string
  tool: string
  serverTaskId: string
  discover?: JsonValue | undefined
  pollIntervalMs: number
}

export type PodMcpControl = {
  token(args: { name: string; url: string }): Promise<McpToken>
  icon(args: {
    name: string
    layer?: EDefinitionOrigin | undefined
    url?: string | undefined
    serverInfo?: PodMcpServerInfo | undefined
  }): Promise<PodMcpIcon | undefined>
  begin(args: { name: string; url: string }): Promise<McpSignInBegin>
  proxy(args: {
    name: string
    transport: PodMcpProxyTransport
    waitMs: number
  }): Promise<PodMcpProxyChannel>
  task(args: PodMcpTaskStart): Promise<{ ok: true } | { ok: false; reason: string }>
}

export const EMPTY_MCP_CONTROL: PodMcpControl = {
  token: async () => ({ kind: EMcpToken.SignIn }),
  begin: async () => ({ ok: false, reason: 'this session cannot start an MCP sign-in' }),
  icon: async () => undefined,
  proxy: async () => {
    throw new MacOfflineError()
  },
  task: async () => ({ ok: false, reason: 'this session cannot follow an MCP task' }),
}

export type PodControl = {
  exposePort(args: { port: number }): Promise<{ url: string; tunnelToken: string }>
  settingsVersions(): Promise<Readonly<Record<ECloudSetting, string>>>
  memory: PodMemory
  gateway: PodGateway
  mcp: PodMcpControl
  routines: PodRoutines
  backlog: PodBacklog
  subscriptions: PodSubscriptions
  artifacts: PodArtifacts
}

export const EMPTY_GATEWAY: PodGateway = Object.freeze({
  apiKey: async () => undefined,
  imageModel: async () => undefined,
})

export type PodClassifierStatus = ClassifierStatus

export type PodClassifier = {
  status(): PodClassifierStatus
  classify(args: Parameters<ClassifierPort['classify']>[0]): Promise<ClassifierOutcome>
}

export const EMPTY_CLASSIFIER: PodClassifier = Object.freeze({
  status: (): PodClassifierStatus => ({ on: false, reason: 'no classifier' }),
  classify: async (): Promise<ClassifierOutcome> => ({
    ok: false,
    fault: EClassifierFault.Unavailable,
    detail: 'this pod has no classifier',
  }),
})

export type PodSubAgent = {
  agentId: string
  appendToParent(drafts: readonly (EventDraft | RecordBody | PluginEventBody)[]): Promise<void>
}

export type PluginPodContext = {
  subAgent?: PodSubAgent | undefined
  bot?: PodBot | undefined
  sessionId: string
  workspaceDirectory?: string | null | undefined
  additionalRepoDirectories?: readonly string[] | undefined
  control: PodControl
  crew: PodCrew
  messages: PodMessages
  classifier: PodClassifier
  modelCalls?: PodModelCalls | undefined
  analytics: PodAnalytics
  sessions: PodSessions
  worktrees: PodWorktrees
  resources: PodResources
  runtime?: PodRuntimeScope | undefined
  append(drafts: readonly (EventDraft | RecordBody | PluginEventBody)[]): Promise<void>
  /** Delivers a turn-taking notice through the agent's queue. */
  notify(event: EventBody, options: { key: string }): Promise<void>
  /** Reads the fold of a registered host view: O(1), never touches the log. */
  view<T>(name: string): T
  /** Resolves to the whole log, hydrating it first; the one call that reads history. */
  history(): Promise<readonly RecordEvent[]>
  /** The whole log, synchronously: throws until `history()` has resolved. */
  events(): readonly RecordEvent[]
  call(
    op: CallOp,
    options?: { signal?: AbortSignal; onOutput?(bytes: Uint8Array): void },
  ): Promise<CallResult>
  live(frame: LiveFrame): void
  onDaemonEvent(listener: (frame: DaemonEventFrame) => void): () => void
  daemonCapabilities?(): readonly string[]
  callAnswer?(key: string): Promise<EDaemonAnswer | undefined>
  log(message: string): void
  env?(): Promise<Record<string, string>>
}

export type SlashLoadResult =
  | { ok: true; drafts: readonly EventDraft[] }
  | { ok: false; reason: string }

export type PodSlash = {
  names(): Promise<readonly string[]>
  load(input: { name: string; argumentText: string }): Promise<SlashLoadResult>
}

export type DaemonReady = { bootId: string; restart: boolean }

export type PodCommandFactory = (
  ctx: PluginPodContext,
) => ReadonlyMap<string, CommandHandler<unknown>>

export type PodSlot = {
  childDeny?: readonly string[] | undefined
  tools?(ctx: PluginPodContext): readonly ToolDefinition[]
  hooks?(ctx: PluginPodContext): HookRegistrations
  prompts: readonly PromptFragment[]
  commands?: PodCommandFactory | undefined
  resources?: readonly PodResource<unknown>[] | undefined
  slash?: ((ctx: PluginPodContext) => PodSlash) | undefined
  onDaemonEvent?(frame: DaemonEventFrame): void
  onDaemonReady?(args: { ctx: PluginPodContext; hello: DaemonReady }): void
  onDaemonRelinked?(args: { ctx: PluginPodContext }): void
}

export type ControlHook = AppendHook

export type ControlSlot = {
  hooks: readonly ControlHook[]
  commands: ReadonlyMap<string, ControlCommandHandler<ControlPlane, unknown>>
}

export type ClientHook = {
  name: string
  appliesTo(event: RecordEvent): boolean
}

export type ClientSlot = {
  hooks: readonly ClientHook[]
  entryFolds?: readonly TranscriptEntryFold[] | undefined
}

export type PluginTransport = 'none' | 'stream'

const noCrew =
  (what: string): (() => never) =>
  () => {
    throw new Error(`this pod has no ${what}`)
  }

export const EMPTY_CREW: PodCrew = Object.freeze({
  spawn: async () => noCrew('sub-agents')(),
  say: async () => noCrew('sub-agents')(),
  stop: async () => noCrew('sub-agents')(),
  resume: async () => noCrew('sub-agents')(),
  setModel: async () => noCrew('sub-agents')(),
  list: () => [],
  report: async () => noCrew('parent to report to')(),
})

export const EMPTY_POD: PodSlot = Object.freeze({ prompts: [] })

export const EMPTY_CONTROL: ControlSlot = Object.freeze({ hooks: [], commands: new Map() })
