import type { FileSystemPort, ProcessPort, ThreadId } from '@dltech/atlas-core'

/** The JSON state a sandbox provider keeps between processes. */
export type SandboxState = { readonly [key: string]: unknown }

/** One live sandbox: the workspace files and the processes that run in it. */
export type SandboxRuntime = {
  readonly sessionId: string
  /** The absolute workspace root. Relative tool paths resolve from it. */
  readonly workspaceRoot: string
  readonly files: FileSystemPort
  readonly processes: ProcessPort
}

export type SandboxOpenOptions = {
  readonly sessionId: string
  readonly workspaceRoot: string
  /** A host directory the provider may use for local state. */
  readonly storagePath: string
  readonly threadId?: ThreadId | undefined
}

export type SandboxStopOptions = {
  readonly sessionId: string
  readonly state?: SandboxState | undefined
}

/**
 * The lifecycle the SDK needs from a sandbox, cut down from the pod `SandboxProvider`. A provider
 * starts a runtime on first use and resumes it from the state the thread log kept.
 */
export abstract class AgentSandboxProvider {
  abstract readonly name: string
  /** Bump when the state shape changes incompatibly; recorded state from another version starts fresh. */
  readonly stateProtocolVersion?: number | undefined

  abstract start(
    args: SandboxOpenOptions,
  ): Promise<{ readonly runtime: SandboxRuntime; readonly state: SandboxState }>

  /** Reconnect to a sandbox `state` names. Throw `SandboxGoneError` when it no longer exists. */
  abstract resume(
    args: SandboxOpenOptions & { readonly state: SandboxState },
  ): Promise<SandboxRuntime>

  /** Release compute for the session. Idempotent when nothing is running. */
  abstract stop(args: SandboxStopOptions): Promise<void>

  /** Stop an idle session and keep its files. Never starts or resumes it. */
  idle?(args: SandboxStopOptions): Promise<void>

  /** Permanently delete the session. Idempotent when nothing exists. */
  delete?(args: SandboxStopOptions): Promise<void>
}

export class SandboxGoneError extends Error {
  constructor(message?: string) {
    super(message ?? 'The sandbox session no longer exists')
    this.name = 'SandboxGoneError'
  }
}
