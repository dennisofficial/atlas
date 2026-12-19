import type { WorkspaceFiles } from '../workspace-files'

export type SandboxJson =
  | null
  | boolean
  | number
  | string
  | readonly SandboxJson[]
  | { readonly [key: string]: SandboxJson }

export type SandboxProcess = {
  readonly pid?: number | undefined
  readonly stdin?: WritableStream<Uint8Array> | undefined
  readonly stdout: ReadableStream<Uint8Array>
  readonly stderr: ReadableStream<Uint8Array>
  wait(): PromiseLike<{ exitCode: number }>
  kill(): PromiseLike<void>
}

export type SandboxSpawnOptions = {
  readonly signal?: AbortSignal | undefined
  readonly stdin?: boolean | undefined
  readonly command: string
  readonly env: Readonly<Record<string, string>>
  readonly workingDirectory: string
}

export type SandboxReadFileOptions = {
  readonly signal?: AbortSignal | undefined
  readonly path: string
}

export type SandboxWriteFilesOptions = {
  readonly signal?: AbortSignal | undefined
  readonly files: readonly { readonly path: string; readonly content: Uint8Array }[]
}

export type SandboxRemovePathOptions = {
  readonly signal?: AbortSignal | undefined
  readonly path: string
  readonly force?: boolean | undefined
  readonly recursive?: boolean | undefined
}

export type SandboxFiles = WorkspaceFiles & {
  /** Every absolute file path under `path`, recursively. */
  listFiles(options: { path: string }): Promise<readonly string[]>
}

export type SandboxExtensions = {
  readonly files?: SandboxFiles | undefined
}

type ReservedSessionMember = 'spawn' | 'readFile' | 'writeFiles' | 'removePath' | 'stop' | 'close'

export type SandboxConnection<Extensions extends object = SandboxExtensions> = {
  /** The absolute directory that relative paths resolve from and commands start in. */
  readonly workspaceRoot?: string | undefined
  spawn(options: SandboxSpawnOptions): Promise<SandboxProcess>
  /** Bytes or a stream, or `null` when the path does not exist. */
  readFile(options: SandboxReadFileOptions): Promise<Uint8Array | ReadableStream<Uint8Array> | null>
  writeFiles(options: SandboxWriteFilesOptions): Promise<void>
  removePath(options: SandboxRemovePathOptions): Promise<void>
  /** Releases compute and keeps the files. */
  stop(): Promise<void>
  /** Releases what this process holds without touching the sandbox. */
  close?(): Promise<void>
  readonly extensions?:
    | (Extensions & { readonly [Key in ReservedSessionMember]?: never })
    | undefined
}

export type SandboxSessionContext = {
  readonly session: { readonly id: string }
  readonly kind: 'session' | 'tool-session'
  readonly storagePath: string
  resolveProjectPath(path: string): string
}

export type SandboxProviderFiles = {
  readonly workspace: readonly { readonly path: string; readonly content: Uint8Array }[]
  readonly skills: readonly { readonly path: string; readonly content: Uint8Array }[]
}

export type SandboxIdentity = { readonly [key: string]: unknown }

export type SandboxPrepareContext = {
  readonly files: SandboxProviderFiles
  readonly isEmpty: boolean
  readonly storagePath: string
  log(message: string): void
  populate(
    connection: SandboxConnection<object>,
    options?: { readonly mountedAt?: string | undefined },
  ): Promise<void>
  resolveProjectPath(path: string): string
  resourcesDirectory(): Promise<string | undefined>
  templateKey(identity: SandboxIdentity): string
}

export type SandboxSessionEndReason = 'completed' | 'expired' | 'failed' | 'deleted'

export type SandboxSessionEndOptions = {
  readonly signal?: AbortSignal | undefined
  readonly reason: SandboxSessionEndReason
}

export type SandboxSessionIdleOptions = {
  readonly signal?: AbortSignal | undefined
}

export type SandboxProviderImplementation<
  OpenOptions extends object | undefined = undefined,
  Artifact extends SandboxJson = SandboxJson,
  State extends SandboxJson = SandboxJson,
  Extensions extends object = SandboxExtensions,
> = {
  prepare(ctx: SandboxPrepareContext): Promise<Artifact>
  start(
    ctx: SandboxSessionContext,
    options: Readonly<OpenOptions> | undefined,
    artifact: Readonly<Artifact>,
  ): Promise<{ readonly connection: SandboxConnection<Extensions>; readonly state: State }>
  resume(
    ctx: SandboxSessionContext,
    artifact: Readonly<Artifact>,
    state: Readonly<State>,
  ): Promise<SandboxConnection<Extensions>>
  onSessionEnd(
    ctx: SandboxSessionContext,
    state: Readonly<State> | null,
    options: SandboxSessionEndOptions,
  ): Promise<void>
  onSessionIdle?(
    ctx: SandboxSessionContext,
    state: Readonly<State> | null,
    options: SandboxSessionIdleOptions,
  ): Promise<void>
  readonly toolSessions?: true | undefined
}

export type SandboxProviderDefinition<
  EnvironmentOptions extends object = object,
  OpenOptions extends object | undefined = undefined,
  Artifact extends SandboxJson = SandboxJson,
  State extends SandboxJson = SandboxJson,
  Extensions extends object = SandboxExtensions,
> = {
  readonly name: string
  readonly stateProtocolVersion?: number | undefined
  environment(
    options: EnvironmentOptions,
  ): SandboxProviderImplementation<OpenOptions, Artifact, State, Extensions>
}

export type SandboxEnvironment<
  OpenOptions extends object | undefined = undefined,
  Artifact extends SandboxJson = SandboxJson,
  State extends SandboxJson = SandboxJson,
  Extensions extends object = SandboxExtensions,
> = {
  readonly name: string
  readonly stateProtocolVersion: number
  readonly idleTimeoutMs: number | false
  readonly prepare?: ((sandbox: SandboxConnection<Extensions>) => void | Promise<void>) | undefined
  readonly implementation: SandboxProviderImplementation<OpenOptions, Artifact, State, Extensions>
}

export type SandboxProvider<EnvironmentOptions extends object = object> = {
  readonly name: string
  environment(options?: EnvironmentOptions): SandboxEnvironment
}

export type SandboxStateRecord = {
  readonly provider: string
  readonly protocol: number
  readonly artifact: SandboxJson
  readonly state: SandboxJson
}

export type SandboxStateStore = {
  load(): Promise<SandboxStateRecord | undefined>
  save(record: SandboxStateRecord): Promise<void>
  clear?(): Promise<void>
}

export type SandboxHandle = {
  readonly providerName: string
  connection(): Promise<SandboxConnection>
  /** The absolute workspace root the connection reports. */
  root(): Promise<string>
  files(): Promise<SandboxFiles>
  /** Marks the sandbox in use, which restarts the idle timer. */
  touch(): void
  /** Ends the sandbox session and calls the provider's `onSessionEnd`. */
  end(reason?: SandboxSessionEndReason): Promise<void>
  /** Ends the session and releases the local connection. */
  close(): Promise<void>
}
