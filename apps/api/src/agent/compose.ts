import { RandomIds } from './runtime/random-ids'
import { composeCommands } from '@dltech/atlas-commands'
import { GithubAppClient, GithubBot, GithubConfig } from '@dltech/atlas-github'
import {
  PanelDemand,
  SessionHolder,
  TerminalDemand,
  type HostPresence,
  type NotifyDispatch,
  type ParkArchivedPod,
  type PodDiskGrowPort,
  type PodCallBus,
  type PodControlClient,
  type TurnEndedHook,
} from '@dltech/atlas-host'
import {
  nativeCommandHandlers,
  nativeCommands,
  nativeControlHandlersOf,
  cancelResize,
  replacePod,
  resize,
} from '@dltech/atlas-native-commands'
import { cloudConfigStore } from './config/cloud-config-store'
import { accessSourceOf } from './config/access-grants'
import { envSecretsReader } from './config/env-secrets'
import { projectFilesSourceOf } from './config/project-files'
import type { McpConfigPort } from '@dltech/atlas-plugin-mcp/pod'
import type { McpControlPort } from './config/mcp-control'
import type { MacLink } from './mac-link/port'
import { macBrowserControlOf } from './browser/mac-browser-control'
import type { McpIconService } from './mcp-icons/mcp-icon-service'
import type { ProjectPhotoPort } from './project-photos/project-photo-port'
import { SecretCipher } from '@dltech/atlas-pods/config/secret-cipher'
import { hostFoldVersionOf } from './host-fold-version'
import { composedPluginsOf, hostViewsOfComposed } from './registered-plugins'
import type { SessionNamer } from './naming/session-namer'
import { sessionNameSuggesterOf } from './naming/session-name-suggester'
import type { ChangeContentStore, ContextContentStore, ControlPlane } from '@dltech/atlas-control'
import type { LogPort, ProductAnalytics, TracePort } from '@dltech/atlas-observability'

import type { ModelTokenService } from './tokens/model-token-service'
import type { GithubTokenReader } from './tokens/github-token-reader'
import type { SigningKeyReader } from './tokens/signing-key-reader'
import type { ConfigSource } from './config/agent-host-config'
import type { AgentHostEnv } from './config/env'
import type { MediaSigner } from './media/media-signer'
import type { MediaStore } from '@dltech/atlas-media'
import type { SandboxProvider } from '@dltech/atlas-pods/sandbox/sandbox-provider'
import { systemTimers, type HostBus, type HostTimers } from '@dltech/atlas-host'
import { SessionNotFoundError } from './config/config-reader'
import { CredentialsUnavailableError } from './config/agent-host-credential-port'
import type { JobsProjectDispatcher } from '../_core/ports/job-dispatcher'
import { podReplaceHandlerOf } from '../_lib/pod-replace/pod-replace-handler'
import { podResizeCancelHandlerOf } from '../_lib/pod-resize/pod-resize-cancel-handler'
import { podResizeHandlerOf } from '../_lib/pod-resize/pod-resize-handler'
import { SANDBOX_HOME_PATH } from '@dltech/atlas-core'
import type { RoutineFolderAccess } from './runtime/routine-folder'
import { startFailureReason } from './start-failure-reason'
import {
  createSessionRuntimeFactory,
  SandboxNotConfiguredError,
} from './runtime/session-runtime-factory'

export const isPermanentStartError = (error: unknown): boolean =>
  error instanceof SandboxNotConfiguredError ||
  error instanceof SessionNotFoundError ||
  error instanceof CredentialsUnavailableError

export type ComposeAgentHostArgs = {
  env: AgentHostEnv
  plane: ControlPlane
  bus: HostBus
  sandbox: SandboxProvider | null
  config: ConfigSource
  tokens: Pick<ModelTokenService, 'issue'>
  namer: SessionNamer
  github: Pick<GithubTokenReader, 'read'>
  signingKey: Pick<SigningKeyReader, 'read'>
  timers?: HostTimers | undefined
  log?: LogPort | undefined
  traceFor?: ((distinctId: string) => TracePort) | undefined
  analytics?: ProductAnalytics | undefined
  media?: MediaSigner | undefined
  mediaStore?: MediaStore | undefined
  changes?: { content: ChangeContentStore } | undefined
  contextMirror?:
    | { content: ContextContentStore; contextDir: (sessionId: string) => string }
    | undefined
  presence: HostPresence
  control: PodControlClient
  macLink: MacLink
  mcpControl: McpControlPort
  mcpConfig: McpConfigPort
  icons?: McpIconService | undefined
  projectPhotos?: ProjectPhotoPort | undefined
  routineFolders?: RoutineFolderAccess | undefined
  dispatcher: JobsProjectDispatcher
  notify?: NotifyDispatch | undefined
  parkArchived?: ParkArchivedPod | undefined
  podDiskGrow?: PodDiskGrowPort | undefined
  turnEnded?: TurnEndedHook | undefined
  podCallBus?: PodCallBus | undefined
  onHostIdChanged?: (() => void) | undefined
}

export const composeAgentHost = (args: ComposeAgentHostArgs): SessionHolder => {
  const timers = args.timers ?? { now: () => Date.now(), ...systemTimers }
  const cipher = new SecretCipher(args.env.secretsEncryptionKey)
  const terminalDemand = new TerminalDemand()
  const panelDemand = new PanelDemand()
  const composedPlugins = composedPluginsOf({ ...args.env, mcpConfig: args.mcpConfig })
  const pluginViews = hostViewsOfComposed(composedPlugins)
  return new SessionHolder({
    presence: args.presence,
    plane: args.plane,
    bus: args.bus,
    timers,
    runtimes: createSessionRuntimeFactory({
      config: args.config,
      tokens: args.tokens,
      github: args.github,
      signingKey: args.signingKey,
      bot: new GithubBot(new GithubAppClient(new GithubConfig(args.env.githubApp))),
      sandbox: args.sandbox,
      daemonSecret: args.env.daemonSecret,
      timers,
      ...(args.traceFor === undefined ? {} : { traceFor: args.traceFor }),
      ...(args.analytics === undefined ? {} : { analytics: args.analytics }),
      media: args.media,
      ...(args.mediaStore === undefined ? {} : { mediaStore: args.mediaStore }),
      plugins: composedPlugins,
      configWrites: cloudConfigStore(args.env),
      projectPhotos: args.projectPhotos,
      routineFolders: args.routineFolders,
      routineBacklog: args.plane.backlog,
      envSecrets: envSecretsReader(args.env),
      access: accessSourceOf(args.env),
      projectFiles: projectFilesSourceOf(args.env),
      cloudVersions: ({ threadId }) => args.control.settingsVersions({ threadId }),
      terminalStreams: (sessionId) => terminalDemand.countOf(sessionId),
      panelHolds: (sessionId) => panelDemand.countOf(sessionId),
      podSizing: args.plane,
      sessions: args.plane,
      browser: macBrowserControlOf({ macLink: args.macLink }),
      ...(args.log === undefined ? {} : { log: args.log }),
    }),
    ids: new RandomIds(),
    isPermanentStartError,
    reasonOfStartError: startFailureReason,
    commands: composeCommands([...nativeCommands, ...composedPlugins.commands]),
    commandHandlers: nativeCommandHandlers,
    podCommands: [composedPlugins.pod.commands],
    pluginViews,
    foldVersion: hostFoldVersionOf(pluginViews),
    controlHandlers: new Map([
      ...nativeControlHandlersOf({
        suggestName: sessionNameSuggesterOf({
          plane: args.plane,
          namer: args.namer,
          onFault: (fault) =>
            args.log?.warn({ source: 'rename', message: `naming failed: ${String(fault)}` }),
        }),
      }),
      [resize.spec.name, podResizeHandlerOf({ plane: args.plane, dispatcher: args.dispatcher })],
      [cancelResize.spec.name, podResizeCancelHandlerOf({ plane: args.plane })],
      [
        replacePod.spec.name,
        podReplaceHandlerOf({ plane: args.plane, dispatcher: args.dispatcher }),
      ],
    ]),
    control: args.control,
    mcp: (sessionId) => args.mcpControl.of(sessionId),
    operator: {
      sessionDir: () => SANDBOX_HOME_PATH,
      openValue: (sealed) => cipher.decrypt(sealed),
    },
    ...(args.changes === undefined ? {} : { changes: args.changes }),
    ...(args.contextMirror === undefined ? {} : { contextMirror: args.contextMirror }),
    ...(args.notify === undefined ? {} : { notify: args.notify }),
    ...(args.parkArchived === undefined ? {} : { parkArchived: args.parkArchived }),
    ...(args.podDiskGrow === undefined ? {} : { podDiskGrow: args.podDiskGrow }),
    ...(args.turnEnded === undefined ? {} : { turnEnded: args.turnEnded }),
    terminalDemand,
    panelDemand,
    ...(args.podCallBus === undefined ? {} : { podCallBus: args.podCallBus }),
    onHostIdChanged: args.onHostIdChanged,
    ...(args.log === undefined ? {} : { log: args.log }),
  })
}
