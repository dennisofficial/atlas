import type { NetworkPolicy } from '@vercel/sandbox'

/** The egress policy passed to `Sandbox.create` unchanged. */
export type VercelNetworkPolicy = NetworkPolicy

export type VercelSandboxCreateOptions = {
  readonly name?: string
  readonly image?: string
  readonly networkPolicy?: VercelNetworkPolicy
  readonly env?: Record<string, string>
  readonly ports?: readonly number[]
  readonly timeout?: number
  readonly persistent?: boolean
}

export type VercelCommand = {
  logs(): AsyncIterable<{ readonly stream: 'stdout' | 'stderr'; readonly data: string }>
  wait(): Promise<{ readonly exitCode: number }>
  kill(): Promise<void>
  writeStdin(data: string | Uint8Array): Promise<void>
  closeStdin(): Promise<void>
}

export type VercelSandboxInstance = {
  readonly name: string
  runCommand(params: {
    readonly cmd: string
    readonly args?: readonly string[]
    readonly cwd?: string
    readonly env?: Record<string, string>
    readonly detached?: true
    readonly stdin?: boolean
  }): Promise<VercelCommand>
  readFileToBuffer(
    file: { readonly path: string },
    opts?: { readonly signal?: AbortSignal },
  ): Promise<Uint8Array | null>
  writeFiles(
    files: readonly { readonly path: string; readonly content: Uint8Array }[],
    opts?: { readonly signal?: AbortSignal },
  ): Promise<void>
  stop(opts?: { readonly signal?: AbortSignal }): Promise<unknown>
}

export type VercelSandboxClient = {
  create(options: VercelSandboxCreateOptions): Promise<VercelSandboxInstance>
  /** Resolves to `null` only when no sandbox has that name. */
  get(options: {
    readonly name: string
    readonly resume: boolean
  }): Promise<VercelSandboxInstance | null>
}

export type VercelSandboxOptions = {
  /** The VCR image the sandbox starts from. Defaults to Vercel's universal image. */
  readonly image?: string | undefined
  /** The egress policy passed to `Sandbox.create` unchanged, including host header injection. */
  readonly networkPolicy?: VercelNetworkPolicy | undefined
  /** Environment variables every command inherits. */
  readonly env?: Record<string, string> | undefined
  /** Ports to expose from the sandbox. */
  readonly ports?: readonly number[] | undefined
  /** Milliseconds before the sandbox auto-terminates. */
  readonly timeout?: number | undefined
  /** Keep the filesystem between sessions. Defaults to true. */
  readonly persistent?: boolean | undefined
  /** The workspace directory inside the sandbox. Defaults to `/vercel/sandbox`. */
  readonly workspaceRoot?: string | undefined
  /** A client to use instead of `@vercel/sandbox`; tests inject a fake. */
  readonly client?: VercelSandboxClient | undefined
}
