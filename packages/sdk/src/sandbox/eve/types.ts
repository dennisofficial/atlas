/** The JSON a provider returns as an artifact or keeps as session state. */
export type EveSandboxJson =
  | null
  | boolean
  | number
  | string
  | readonly EveSandboxJson[]
  | { readonly [key: string]: EveSandboxJson }

/** An eve sandbox environment: the value `provider.environment(options)` returns. */
export type EveSandboxEnvironment = {
  readonly provider: string
  open(...args: readonly never[]): PromiseLike<unknown>
}

export type EveSandboxOptions = {
  /** The artifact your eve build produced. The SDK runs the provider's `prepare` on first start when omitted. */
  readonly artifact?: EveSandboxJson | undefined
  /** The options eve passes to `start`. Use it for the provider's own open options, such as `cwd`. */
  readonly openOptions?: object | undefined
  /** The workspace root when the connection does not report one. */
  readonly workspaceRoot?: string | undefined
}

/** One live sandbox as an eve provider returns it: byte-level files and processes. */
export type EveSandboxConnection = {
  readonly workspaceRoot?: string | undefined
  spawn(options: {
    readonly command: string
    readonly workingDirectory: string
    readonly env: Readonly<Record<string, string>>
    readonly signal?: AbortSignal | undefined
  }): Promise<EveSandboxProcess>
  readFile(options: {
    readonly path: string
    readonly signal?: AbortSignal | undefined
  }): Promise<Uint8Array | ReadableStream<Uint8Array> | null>
  writeFiles(options: {
    readonly files: readonly { readonly path: string; readonly content: Uint8Array }[]
  }): Promise<void>
  removePath(options: {
    readonly path: string
    readonly force?: boolean | undefined
    readonly recursive?: boolean | undefined
  }): Promise<void>
  stop(): Promise<void>
  close?(): Promise<void>
}

export type EveSandboxProcess = {
  readonly stdout: ReadableStream<Uint8Array>
  readonly stderr: ReadableStream<Uint8Array>
  wait(): PromiseLike<{ readonly exitCode: number }>
  kill(): PromiseLike<void>
}

export type EveSessionContext = {
  readonly session: {
    readonly id: string
    readonly auth: { readonly current: null; readonly initiator: null }
    readonly turn: { readonly id: string; readonly sequence: number }
  }
  readonly kind: 'session'
  readonly storagePath: string
  resolveProjectPath(path: string): string
}

export type EvePrepareContext = {
  readonly files: {
    list(): Promise<readonly string[]>
    read(path: string): Promise<Uint8Array>
    readText(path: string): Promise<string>
  }
  readonly isEmpty: boolean
  readonly storagePath: string
  log(message: string): void
  populate(connection: EveSandboxConnection): Promise<void>
  resolveProjectPath(path: string): string
  resourcesDirectory(): Promise<string | undefined>
  templateKey(identity: object): string
}

export type EveSessionEndReason = 'completed' | 'expired' | 'failed' | 'deleted'

export type EveProviderImplementation = {
  prepare(context: EvePrepareContext): Promise<EveSandboxJson>
  start(
    context: EveSessionContext,
    options: object | undefined,
    artifact: EveSandboxJson,
  ): Promise<{ readonly connection: EveSandboxConnection; readonly state: EveSandboxJson }>
  resume(
    context: EveSessionContext,
    artifact: EveSandboxJson,
    state: EveSandboxJson,
  ): Promise<EveSandboxConnection>
  onSessionEnd(
    context: EveSessionContext,
    state: EveSandboxJson | null,
    options: { readonly reason: EveSessionEndReason; readonly signal?: AbortSignal | undefined },
  ): Promise<void>
  onSessionIdle?(
    context: EveSessionContext,
    state: EveSandboxJson | null,
    options: { readonly signal?: AbortSignal | undefined },
  ): Promise<void>
}

export type EveProviderRuntime = {
  readonly implementation: EveProviderImplementation
  readonly providerName: string
  readonly stateProtocolVersion: number
}
