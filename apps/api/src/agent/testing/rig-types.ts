import type { RotationSettings } from '@dltech/atlas-core'
import type { FaultProxy } from '@dltech/atlas-host/testing'

import type { ToolGate } from './gated-tools'
import type { EHostFault } from './host-faults'

export type HostProcess = {
  label: string
  dbProxy?: FaultProxy
  daemonProxy?: FaultProxy
  kill(signal: 'SIGKILL' | 'SIGTERM'): void
  pause(): void
  resume(): void
  exited: Promise<number>
  logs(): string[]
}

export type ReadEvent = { seq: number; type: string; event: unknown }

export type PanelBeats = { stop(): Promise<void> }

export type HostKnobs = {
  daemonUrls?: Record<string, string>
  appendRetryMs?: number
  drainCapMs?: number
  drainAbortCapMs?: number
  pingMs?: number
  poolMax?: number
  noRing?: boolean
  queryTimeoutMs?: number
  toolOutputFile?: string
  sweepMs?: number
  fault?: EHostFault
  pluginToolGate?: ToolGate
  faultTools?: boolean
  faultResources?: boolean
  plugins?: boolean
  prodPorts?: boolean
  mcpServersFile?: string
  modelRequestsFile?: string
  scriptedContextWindow?: number
  rotation?: RotationSettings
  mediaStoreRoot?: string
  contextMirrorDir?: string
  notifyLog?: boolean
  podResizeLog?: boolean
  probePort?: number
  wakeGateFile?: string
  observeGateFile?: string
  projectFilesFile?: string
  projectFilesGate?: string
  instanceIdFile?: string
  remoteDir?: string
  signingKey?: boolean
  atlasBot?: boolean
  /** gives every session a routine folder, kept in the S3 server at this address */
  routineFolderEndpoint?: string
}
