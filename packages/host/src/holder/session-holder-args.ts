import type { CommandRegistry } from '@dltech/atlas-commands'
import type { PodMcpControl, PodCommandFactory } from '@dltech/atlas-plugin-sdk'
import type { IdPort, PluginViewFold } from '@dltech/atlas-core'
import type { ChangeContentStore, ContextContentStore, ControlPlane } from '@dltech/atlas-control'
import type { LogPort } from '@dltech/atlas-observability'

import type { HostBus, HostPresence, HostTimers, PodPeers, SessionRuntimeFactory } from './ports'
import type { ParkArchivedPod } from './park-archived'
import type { PodDiskGrowPort } from './pod-disk-grow'
import type { PodControlClient } from './pod-control'
import type { CommandHandlers, ControlHandlers } from './command-intake'
import type { NotifyDispatch } from './notify-dispatch'
import type { PanelDemand } from './panel-demand'
import type { PodCallBus } from './pod-call-port'
import type { TerminalDemand } from './terminal-demand'
import type { TurnEndedHook } from './turn-ended-hook'
import { DRAIN_IN_FLIGHT_CAP_MS } from './drain-cap'
import { DEFAULT_APPEND_RETRY_MS } from './record/retry-deadline'

export type SessionHolderArgs = {
  presence: HostPresence
  plane: ControlPlane
  bus: HostBus
  timers: HostTimers
  runtimes: SessionRuntimeFactory
  ids: IdPort
  podPeers?: PodPeers | undefined
  appendRetryMs?: number | undefined
  drainCapMs?: number | undefined
  sweepMs?: number | undefined
  isPermanentStartError?: ((error: unknown) => boolean) | undefined
  reasonOfStartError?: ((error: unknown) => string) | undefined
  commands?: CommandRegistry | undefined
  commandHandlers?: CommandHandlers | undefined
  podCommands?: readonly PodCommandFactory[] | undefined
  pluginViews?: readonly PluginViewFold[] | undefined
  foldVersion: string
  controlHandlers?: ControlHandlers | undefined
  control?: PodControlClient | undefined
  mcp?: ((sessionId: string) => PodMcpControl) | undefined
  operator?:
    | {
        sessionDir: (sessionId: string) => string
        openValue: (sealed: string) => string
      }
    | undefined
  changes?: { content: ChangeContentStore } | undefined
  contextMirror?:
    | { content: ContextContentStore; contextDir: (sessionId: string) => string }
    | undefined
  notify?: NotifyDispatch | undefined
  parkArchived?: ParkArchivedPod | undefined
  podDiskGrow?: PodDiskGrowPort | undefined
  turnEnded?: TurnEndedHook | undefined
  log?: LogPort | undefined
  onHostIdChanged?: (() => void) | undefined
  terminalDemand?: TerminalDemand | undefined
  panelDemand?: PanelDemand | undefined
  podCallBus?: PodCallBus | undefined
}

export const SESSION_HOLDER_DEFAULTS = {
  appendRetryMs: DEFAULT_APPEND_RETRY_MS,
  drainCapMs: DRAIN_IN_FLIGHT_CAP_MS,
  sweepMs: 20_000,
} as const
