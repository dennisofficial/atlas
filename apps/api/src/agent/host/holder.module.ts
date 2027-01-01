import { Global, Module, type Provider } from '@nestjs/common'
import { ChangeContentStore, ContextContentStore, type ControlPlane } from '@dltech/atlas-control'
import type {
  HostBus,
  HostPresence,
  PodCallBus,
  PodControlClient,
  SessionHolder,
  TerminalDemand,
} from '@dltech/atlas-host'
import type { LogPort, ProductAnalytics, TracePort } from '@dltech/atlas-observability'

import { PRODUCT_ANALYTICS, TRACE_FOR } from '../analytics/tokens'
import { createPodMetricsBus, type PodMetricsBus } from '../bus/pod-metrics-bus'
import { PodMetricsRelay } from '../bus/pod-metrics-relay'
import type { PgWakeListener } from '../bus/pg-wake-listener'
import { composeAgentHost } from '../compose'
import { db } from '@dltech/atlas-db'
import { SecretCipher } from '@dltech/atlas-pods/config/secret-cipher'
import { sessionNamerOf } from '../naming/session-namer'
import { MacLinkModule } from '../mac-link/mac-link.module'
import { MAC_LINK } from '../mac-link/port'
import type { MacLink } from '../mac-link/port'
import { mcpControlPort, type McpControlPort } from '../config/mcp-control'
import { mcpServerPort } from '../config/mcp-servers'
import { notifyDispatchOf } from './notify.port'
import { parkArchivedDispatchOf } from './park-archived.port'
import { podDiskGrowOf } from './pod-disk-grow.port'
import { podOpsOf, type PodOps } from './pod-ops'
import { POD_METRICS_BUS, POD_METRICS_RELAY, POD_OPS, TERMINAL_DEMAND } from './tokens'
import type { ConfigSource } from '../config/agent-host-config'
import type { AgentHostEnv } from '../config/env'
import type { SandboxProvider } from '@dltech/atlas-pods/sandbox/sandbox-provider'
import type { GithubTokenReader } from '../tokens/github-token-reader'
import type { ModelTokenService } from '../tokens/model-token-service'
import type { SigningKeyReader } from '../tokens/signing-key-reader'
import { UnavailableChangeContentStore } from '../../_lib/changes/change-content.provider'
import {
  contextContentStoreProvider,
  UnavailableContextContentStore,
} from '../../_lib/changes/context-content.provider'
import { JobsProjectDispatcher } from '../../_core/ports/job-dispatcher'
import { ControlModule } from './control.module'
import { contextDirOf } from '../runtime/session-paths'
import { HostWatchService } from './host-watch-service'
import type { McpIconService } from '../mcp-icons/mcp-icon-service'
import { projectPhotoPortOf } from '../project-photos/project-photo-port'
import type { ProjectPhotoService } from '../project-photos/project-photo-service'
import type { MediaSignerSource } from './media-signer-source'
import { RuntimeModule } from './runtime.module'
import { USAGE } from './tokens'
import type { UsageService } from '../usage/usage-service'
import {
  AGENT_HOST_ENV,
  CONFIG_SOURCE,
  CONTROL_PLANE,
  GITHUB_TOKENS,
  HOLDER,
  HOST_BUS,
  HOST_WATCH,
  LOG,
  MCP_CONFIG,
  MCP_CONTROL,
  MCP_ICONS,
  MEDIA_SIGNER,
  MODEL_TOKENS,
  POD_CALL_BUS,
  POD_CONTROL,
  PRESENCE,
  PROJECT_PHOTOS,
  ROUTINE_FOLDERS,
  SANDBOX,
  SIGNING_KEYS,
  WAKE_LISTENER,
} from './tokens'
import type { RoutineFolderAccess } from '../runtime/routine-folder'
import { routineFoldersProvider } from './routine-folders.provider'

const hostWatchProvider: Provider = {
  provide: HOST_WATCH,
  useFactory: (env: AgentHostEnv, wakes: PgWakeListener, log: LogPort): HostWatchService =>
    new HostWatchService({ env, wakes, log }),
  inject: [AGENT_HOST_ENV, WAKE_LISTENER, LOG],
}

const mcpControlProvider: Provider = {
  provide: MCP_CONTROL,
  useFactory: (
    env: AgentHostEnv,
    macLink: MacLink,
    icons: McpIconService,
    plane: ControlPlane,
  ): McpControlPort => mcpControlPort({ env, macLink, icons, plane }),
  inject: [AGENT_HOST_ENV, MAC_LINK, MCP_ICONS, CONTROL_PLANE],
}

const mcpConfigProvider: Provider = {
  provide: MCP_CONFIG,
  useFactory: (env: AgentHostEnv) => mcpServerPort(env),
  inject: [AGENT_HOST_ENV],
}

const holderProvider: Provider = {
  provide: HOLDER,
  useFactory: (
    env: AgentHostEnv,
    plane: ControlPlane,
    bus: HostBus,
    sandbox: SandboxProvider | null,
    config: ConfigSource,
    tokens: ModelTokenService,
    github: GithubTokenReader,
    signingKey: SigningKeyReader,
    media: MediaSignerSource,
    presence: HostPresence,
    control: PodControlClient,
    content: ChangeContentStore,
    context: ContextContentStore,
    log: LogPort,
    watch: HostWatchService,
    macLink: MacLink,
    dispatcher: JobsProjectDispatcher,
    traceFor: (distinctId: string) => TracePort,
    analytics: ProductAnalytics,
    usage: UsageService,
    podCallBus: PodCallBus,
    icons: McpIconService,
    photos: ProjectPhotoService,
    mcpControl: McpControlPort,
    mcpConfig: ReturnType<typeof mcpServerPort>,
    routineFolders: RoutineFolderAccess | null,
  ): SessionHolder =>
    composeAgentHost({
      env,
      plane,
      bus,
      sandbox,
      config,
      tokens,
      namer: sessionNamerOf({
        db,
        cipher: new SecretCipher(env.secretsEncryptionKey),
        tokens,
        traceFor,
      }),
      github,
      signingKey,
      presence,
      control,
      macLink,
      mcpControl,
      mcpConfig,
      dispatcher,
      log,
      traceFor,
      analytics,
      podCallBus,
      icons,
      projectPhotos: projectPhotoPortOf({ db, service: photos }),
      ...(routineFolders === null ? {} : { routineFolders }),
      notify: notifyDispatchOf({ dispatcher }),
      parkArchived: parkArchivedDispatchOf({ plane, dispatcher, log }),
      podDiskGrow: podDiskGrowOf({ plane, dispatcher }),
      turnEnded: (args) => usage.refreshAfterTurn({ sessionId: args.sessionId }),
      onHostIdChanged: () => watch.recompute(),
      ...(media.signer === undefined ? {} : { media: media.signer }),
      ...(media.store === undefined ? {} : { mediaStore: media.store }),
      ...(content instanceof UnavailableChangeContentStore ? {} : { changes: { content } }),
      ...(context instanceof UnavailableContextContentStore
        ? {}
        : { contextMirror: { content: context, contextDir: () => contextDirOf() } }),
    }),
  inject: [
    AGENT_HOST_ENV,
    CONTROL_PLANE,
    HOST_BUS,
    SANDBOX,
    CONFIG_SOURCE,
    MODEL_TOKENS,
    GITHUB_TOKENS,
    SIGNING_KEYS,
    MEDIA_SIGNER,
    PRESENCE,
    POD_CONTROL,
    ChangeContentStore,
    ContextContentStore,
    LOG,
    HOST_WATCH,
    MAC_LINK,
    JobsProjectDispatcher,
    TRACE_FOR,
    PRODUCT_ANALYTICS,
    USAGE,
    POD_CALL_BUS,
    MCP_ICONS,
    PROJECT_PHOTOS,
    MCP_CONTROL,
    MCP_CONFIG,
    ROUTINE_FOLDERS,
  ],
}

const terminalDemandProvider: Provider = {
  provide: TERMINAL_DEMAND,
  useFactory: (holder: SessionHolder): TerminalDemand => holder.demandOf().terminal,
  inject: [HOLDER],
}

const podOpsProvider: Provider = {
  provide: POD_OPS,
  useFactory: (holder: SessionHolder) => podOpsOf({ holder }),
  inject: [HOLDER],
}

const podMetricsBusProvider: Provider = {
  provide: POD_METRICS_BUS,
  useFactory: (env: AgentHostEnv, log: LogPort): PodMetricsBus =>
    createPodMetricsBus({ url: env.redisUrl, log }),
  inject: [AGENT_HOST_ENV, LOG],
}

const podMetricsRelayProvider: Provider = {
  provide: POD_METRICS_RELAY,
  useFactory: (ops: PodOps, bus: PodMetricsBus, log: LogPort): PodMetricsRelay =>
    new PodMetricsRelay({ ops, bus, log }),
  inject: [POD_OPS, POD_METRICS_BUS, LOG],
}

@Global()
@Module({
  imports: [ControlModule, RuntimeModule, MacLinkModule],
  providers: [
    mcpControlProvider,
    mcpConfigProvider,
    hostWatchProvider,
    holderProvider,
    podOpsProvider,
    podMetricsBusProvider,
    podMetricsRelayProvider,
    terminalDemandProvider,
    contextContentStoreProvider,
    routineFoldersProvider,
  ],
  exports: [
    ControlModule,
    RuntimeModule,
    HOST_WATCH,
    HOLDER,
    POD_OPS,
    POD_METRICS_BUS,
    POD_METRICS_RELAY,
    TERMINAL_DEMAND,
    ContextContentStore,
    MCP_CONTROL,
    MCP_CONFIG,
  ],
})
export class HolderModule {}
