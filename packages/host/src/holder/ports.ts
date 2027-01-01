import type {
  AssemblyPipeline,
  ClassifierPort,
  ClassifierStatus,
  ESetupPhase,
  HookRegistrations,
  MediaUrlResolver,
  ModelChoice,
  ModelPort,
  CloudSynced,
  ECloudSetting,
  ModelRef,
  ModelRole,
  PreparedOn,
  PromptSpawner,
  SaidUpload,
  RotationSettings,
  SandboxWakeFailure,
  SpawnFile,
  ThreadId,
  WorkspaceStepReport,
} from '@dltech/atlas-core'
import type {
  NormalizeFailure,
  SaidUploadsPort,
  ToolEffectResolver,
  ToolRegistry,
} from '@dltech/atlas-agent'
import type { TracePort } from '@dltech/atlas-observability'
import type {
  ComposedPlugins,
  PodAnalytics,
  PodBot,
  PodRuntimeScope,
} from '@dltech/atlas-plugin-sdk'
import type { CloudChanged, LiveFrame } from '@dltech/atlas-protocol'

import type { RemoteCalls } from '../calls/remote-calls'
import type { FilesReadyGate } from '../calls/files-ready-gate'
import type { WorkspaceGate } from '../calls/workspace-gate'
import type { CommandOutputPort } from './command-output-relay'
import type { PictureStore } from './record/record-pictures'
import type { AttachmentCapture } from './record/record-captures'

export type HostBus = {
  onWake(listener: (sessionId: string) => void): () => void
  onResync(listener: () => void): () => void
  onCloudChanged?(listener: (change: CloudChanged) => void): () => void
  live(args: { key: string; frame: LiveFrame }): Promise<void>
  commandOutput?: CommandOutputPort | undefined
  panelHold(args: { sessionId: string; ttlMs: number }): Promise<void>
  onPanelHold(listener: (hold: { sessionId: string; ttlMs: number }) => void): () => void
  panelHoldMs?(sessionId: string): Promise<number>
}

export const fireLive = (args: { bus: HostBus; key: string; frame: LiveFrame }): void => {
  const { bus, ...frameArgs } = args
  void bus.live(frameArgs).catch(() => undefined)
}

export type HostPresence = {
  register(): Promise<number>
  onLost(listener: (hostId: number) => void): () => void
  abandon(hostId: number): Promise<void>
  close(): Promise<void>
}

export type HostTimers = {
  now(): number
  setTimeout(handler: () => void, ms: number): unknown
  clearTimeout(timer: unknown): void
  random(): number
}

export type CapturedBase = { repoPath: string; base: string }

export type BootNotice = { slot: string; content: string }

export type PrepareResult =
  | {
      ok: true
      warnings?: readonly string[] | undefined
      bases?: readonly CapturedBase[]
      notices?: readonly BootNotice[] | undefined
      timings?: Readonly<Record<string, number>> | undefined
      instanceId?: string | undefined
      reused?: boolean | undefined
      cloud?: CloudSynced | undefined
    }
  | { ok: false; reason: string; wakeFailure?: SandboxWakeFailure | undefined }

export type SetupLifecycle =
  | { phase: ESetupPhase.Started; script: string }
  | {
      phase: ESetupPhase.Finished
      script: string
      ok: boolean
      durationMs: number
      output: string
    }

export type PrepareStepReporter = (step: WorkspaceStepReport, producedAtMs?: number) => void

export type RoleModelRequest = { role: ModelRole; root?: ModelChoice | undefined }

export type RoleModelChoice = ModelChoice & { unavailable?: ModelRef | undefined }

export enum ELastWake {
  Pending = 'pending',
  Ok = 'ok',
  Failed = 'failed',
}

export type SandboxWakeWatch = {
  provider: string
  instanceId(): Promise<string | undefined>
  sleptForMs(): Promise<number | undefined>
  lastWake(): ELastWake
  wakeStartedAtMs(): number | undefined
}

export type SessionRuntime = {
  pluginScope?: PodRuntimeScope | undefined
  remoteCalls: RemoteCalls
  workspaceGate?: WorkspaceGate | undefined
  filesReadyGate?: FilesReadyGate | undefined
  sandboxWake?: SandboxWakeWatch | undefined
  trace?: TracePort | undefined
  model: ModelPort
  classifier: ClassifierPort
  classifierStatus: ClassifierStatus
  rotation: RotationSettings
  analytics?: PodAnalytics | undefined
  modelChoice: ModelChoice
  choiceFor(request: RoleModelRequest): RoleModelChoice
  modelLabelOf(ref: ModelRef): string
  modelOf(choice: ModelChoice): ModelPort
  tools: ToolRegistry
  daemonTools: ReadonlySet<string>
  effectOf: ToolEffectResolver
  assembly: AssemblyPipeline
  childAssembly?: AssemblyPipeline | undefined
  childDeny?: readonly string[] | undefined
  uploads?: SaidUploadsPort | undefined
  placeContextFiles?: (args: {
    files: readonly SpawnFile[]
  }) => Promise<{ written: number; refused: readonly string[] }>
  mediaUrls?: MediaUrlResolver | undefined
  pictures?: PictureStore | undefined
  captures?: AttachmentCapture | undefined
  uploadMessageFiles?:
    | ((args: {
        paths: readonly string[]
        key?: string | undefined
      }) => Promise<readonly SaidUpload[]>)
    | undefined
  normalizeFailure: NormalizeFailure
  launchDirectory: string
  additionalRepoDirectories?: readonly string[] | undefined
  watchedRepos(): Promise<readonly string[]>
  onRepo?: ((listener: (repoPath: string) => void) => () => void) | undefined
  watchedCheckouts(): Promise<readonly string[]>
  onCheckout?: ((listener: (checkoutPath: string) => void) => () => void) | undefined
  baseBranchOf(repoPath: string): string | null
  plugins?: ComposedPlugins | undefined
  hooks?: HookRegistrations | undefined
  runningShells(): Promise<number>
  terminalStreams?: (() => number) | undefined
  panelHolds?: (() => number) | undefined
  env?: (() => Promise<Record<string, string>>) | undefined
  bot?: PodBot | undefined
  prepare(onStep?: PrepareStepReporter): Promise<PrepareResult>
  cloudChanged?: ((changed: readonly ECloudSetting[]) => void) | undefined
  syncCloud?(args: { recorded: CloudSynced; podReady: boolean }): Promise<CloudSynced | undefined>
  mountCheckout?(args: { directory: string }): Promise<void>
  subscribePrepareOutput?(listener: (text: string) => void): void
  subscribeSetup?(listener: (lifecycle: SetupLifecycle) => void): void
  stop(): Promise<void>
  release(): Promise<void>
}

export type PodPeers = {
  placed(args: { podSessionId: string; excludeSessionId: string }): Promise<number>
}

export type SessionRuntimeFactory = (args: {
  sessionId: string
  podSessionId: string
  podPeers?: PodPeers | undefined
  threadId: ThreadId
  epoch: number
  signal: AbortSignal
  spawner?: Promise<PromptSpawner | undefined> | undefined
  preparedOn?: Promise<PreparedOn | undefined> | undefined
}) => Promise<SessionRuntime>
