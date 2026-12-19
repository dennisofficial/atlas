import type { FileSystemPort, ProcessPort } from '@dltech/atlas-core'
import type {
  AgentSandboxProvider,
  SandboxRuntime,
  SandboxState,
} from '@dltech/atlas-pods/sandbox/agent-sandbox-provider'

export type {
  AgentSandboxProvider,
  SandboxOpenOptions,
  SandboxRuntime,
  SandboxState,
  SandboxStopOptions,
} from '@dltech/atlas-pods/sandbox/agent-sandbox-provider'
export { SandboxGoneError } from '@dltech/atlas-pods/sandbox/agent-sandbox-provider'
export { AgentSandboxProvider as SandboxProvider } from '@dltech/atlas-pods/sandbox/agent-sandbox-provider'

export type SandboxSessionEndReason = 'completed' | 'expired' | 'failed' | 'deleted'

/** What the thread log keeps so a new process can resume the sandbox. */
export type SandboxSessionState = {
  readonly provider: string
  readonly protocol: number
  readonly state: SandboxState
}

export type SandboxStateStore = {
  load(): Promise<SandboxSessionState | undefined>
  save(state: SandboxSessionState): Promise<void>
  clear?(): Promise<void>
}

export type CreateSandboxSessionOptions = {
  readonly provider: AgentSandboxProvider
  /** The session id the provider derives its native sandbox name from. Defaults to the thread id. */
  readonly sessionId?: string | undefined
  readonly threadId?: string | undefined
  /** The absolute workspace root. Defaults to `process.cwd()`. */
  readonly workspaceDirectory?: string | undefined
  /** A host directory the provider may use for local state. */
  readonly storagePath?: string | undefined
  /** Where the provider's state is persisted. Defaults to memory. */
  readonly stateStore?: SandboxStateStore | undefined
  /** Stop an idle session after this long. `false` never stops it. */
  readonly idleTimeoutMs?: number | false | undefined
}

/** One sandbox session, opened lazily on the first tool call. */
export type SandboxSession = {
  readonly providerName: string
  runtime(): Promise<SandboxRuntime>
  files(): Promise<FileSystemPort>
  processes(): Promise<ProcessPort>
  /** The absolute workspace root the tool paths resolve from. */
  root(): Promise<string>
  /** Marks the sandbox in use. The idle timer restarts once every running operation ends. */
  touch(): void
  /** Ends the sandbox session and calls the provider's `stop`. */
  end(reason?: SandboxSessionEndReason): Promise<void>
  /** Ends the session for good and releases the local connection. */
  close(): Promise<void>
}
