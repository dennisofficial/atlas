import type { Sandbox as VercelSandbox } from '@vercel/sandbox'

import { defineSandboxProvider } from '../define'
import { SandboxSessionGoneError } from '../errors'
import { remoteFiles } from '../remote-files'
import type {
  SandboxConnection,
  SandboxJson,
  SandboxProcess,
  SandboxProvider,
  SandboxSpawnOptions,
} from '../types'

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
  get(options: { readonly name: string; readonly resume: boolean }): Promise<VercelSandboxInstance>
}

/** The egress policy passed to `Sandbox.create` unchanged. */
export type VercelNetworkPolicy = Readonly<Record<string, unknown>>

export type VercelSandboxCreateOptions = {
  readonly name?: string
  readonly image?: string
  readonly networkPolicy?: VercelNetworkPolicy
  readonly env?: Record<string, string>
  readonly ports?: readonly number[]
  readonly timeout?: number
  readonly persistent?: boolean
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

type VercelState = { readonly name: string }
type VercelArtifact = { readonly image: string | null; readonly persistent: boolean }

const artifactOf = (value: SandboxJson): VercelArtifact => value as VercelArtifact
const stateOf = (value: SandboxJson): VercelState => value as VercelState

const WORKSPACE_ROOT = '/vercel/sandbox'

const adapt = (sandbox: VercelSandbox): VercelSandboxInstance => ({
  name: sandbox.name,
  runCommand: (params) =>
    sandbox.runCommand({
      cmd: params.cmd,
      ...(params.args === undefined ? {} : { args: [...params.args] }),
      ...(params.cwd === undefined ? {} : { cwd: params.cwd }),
      ...(params.env === undefined ? {} : { env: params.env }),
      ...(params.detached === true ? { detached: true as const } : {}),
      ...(params.stdin === undefined ? {} : { stdin: params.stdin }),
    }) as unknown as Promise<VercelCommand>,
  readFileToBuffer: (file, opts) => sandbox.readFileToBuffer(file, opts),
  writeFiles: (files, opts) =>
    sandbox.writeFiles(
      files.map((file) => ({ path: file.path, content: Buffer.from(file.content) })),
      opts,
    ),
  stop: async (opts) => {
    await sandbox.stop(opts)
  },
})

const defaultClient = async (): Promise<VercelSandboxClient> => {
  const { Sandbox } = await import('@vercel/sandbox')
  return {
    create: async (options) =>
      adapt(
        await Sandbox.create({
          ...(options.name === undefined ? {} : { name: options.name }),
          ...(options.image === undefined ? {} : { image: options.image }),
          ...(options.networkPolicy === undefined ? {} : { networkPolicy: options.networkPolicy }),
          ...(options.env === undefined ? {} : { env: options.env }),
          ...(options.ports === undefined ? {} : { ports: [...options.ports] }),
          ...(options.timeout === undefined ? {} : { timeout: options.timeout }),
          ...(options.persistent === undefined ? {} : { persistent: options.persistent }),
        }),
      ),
    get: async (options) => adapt(await Sandbox.get(options)),
  }
}

const logStreams = (
  command: VercelCommand,
): {
  readonly stdout: ReadableStream<Uint8Array>
  readonly stderr: ReadableStream<Uint8Array>
} => {
  const encoder = new TextEncoder()
  let out: ReadableStreamDefaultController<Uint8Array> | undefined
  let err: ReadableStreamDefaultController<Uint8Array> | undefined
  let pending: { readonly stream: 'stdout' | 'stderr'; readonly data: string }[] = []
  const write = (line: { readonly stream: 'stdout' | 'stderr'; readonly data: string }): void => {
    const controller = line.stream === 'stdout' ? out : err
    if (controller === undefined) pending.push(line)
    else controller.enqueue(encoder.encode(line.data))
  }
  const stdout = new ReadableStream<Uint8Array>({
    start(controller) {
      out = controller
      for (const line of pending) if (line.stream === 'stdout') write(line)
      pending = pending.filter((line) => line.stream !== 'stdout')
    },
  })
  const stderr = new ReadableStream<Uint8Array>({
    start(controller) {
      err = controller
      for (const line of pending) if (line.stream === 'stderr') write(line)
      pending = []
    },
  })
  void (async () => {
    try {
      for await (const line of command.logs()) write(line)
    } catch {}
    out?.close()
    err?.close()
  })()
  return { stdout, stderr }
}

const processOf = (command: VercelCommand, stdin: boolean): SandboxProcess => {
  const streams = logStreams(command)
  return {
    ...(stdin
      ? {
          stdin: new WritableStream<Uint8Array>({
            write: (chunk) => command.writeStdin(chunk),
            close: () => command.closeStdin(),
          }),
        }
      : {}),
    stdout: streams.stdout,
    stderr: streams.stderr,
    wait: async () => ({ exitCode: (await command.wait()).exitCode }),
    kill: () => command.kill(),
  }
}

const removeCommandOf = (options: {
  readonly path: string
  readonly force?: boolean | undefined
  readonly recursive?: boolean | undefined
}): string =>
  `rm ${options.recursive === true ? '-r ' : ''}${options.force === true ? '-f ' : ''}-- '${options.path.replaceAll("'", `'\\''`)}'`

export const vercelConnection = (args: {
  readonly sandbox: VercelSandboxInstance
  readonly workspaceRoot: string
}): SandboxConnection => {
  const connection: SandboxConnection = {
    workspaceRoot: args.workspaceRoot,
    spawn: async (options: SandboxSpawnOptions) => {
      const command = await args.sandbox.runCommand({
        cmd: 'bash',
        args: ['-lc', options.command],
        cwd: options.workingDirectory,
        env: { ...options.env },
        detached: true,
        ...(options.stdin === true ? { stdin: true } : {}),
      })
      options.signal?.addEventListener('abort', () => void command.kill(), { once: true })
      return processOf(command, options.stdin === true)
    },
    readFile: async (options) => {
      const bytes = await args.sandbox.readFileToBuffer(
        { path: options.path },
        options.signal === undefined ? {} : { signal: options.signal },
      )
      return bytes === null ? null : new Uint8Array(bytes)
    },
    writeFiles: async (options) => {
      await args.sandbox.writeFiles(
        options.files,
        options.signal === undefined ? {} : { signal: options.signal },
      )
    },
    removePath: async (options) => {
      await args.sandbox.runCommand({
        cmd: 'bash',
        args: ['-lc', removeCommandOf(options)],
        cwd: args.workspaceRoot,
      })
    },
    stop: async () => {
      await args.sandbox.stop()
    },
    close: async () => undefined,
  }
  return Object.assign(connection, { extensions: { files: remoteFiles(connection) } })
}

/** A Vercel Sandbox provider on `@vercel/sandbox` v5. The package is an optional peer dependency. */
export const vercelSandbox = (options: VercelSandboxOptions = {}): SandboxProvider => {
  const live = new Map<string, VercelSandboxInstance>()
  const clientOf = async (): Promise<VercelSandboxClient> =>
    options.client ?? (await defaultClient())
  return defineSandboxProvider<VercelSandboxOptions>({
    name: 'vercel',
    environment: () => {
      const workspaceRoot = options.workspaceRoot ?? WORKSPACE_ROOT
      const connectionFor = (sandbox: VercelSandboxInstance): SandboxConnection => {
        live.set(sandbox.name, sandbox)
        return vercelConnection({ sandbox, workspaceRoot })
      }
      return {
        prepare: async () => ({
          image: options.image ?? null,
          persistent: options.persistent ?? true,
        }),
        start: async (_ctx, _open, artifact) => {
          const client = await clientOf()
          const prepared = artifactOf(artifact)
          const sandbox = await client.create({
            ...(prepared.image === null ? {} : { image: prepared.image }),
            ...(options.networkPolicy === undefined
              ? {}
              : { networkPolicy: options.networkPolicy }),
            ...(options.env === undefined ? {} : { env: options.env }),
            ...(options.ports === undefined ? {} : { ports: [...options.ports] }),
            ...(options.timeout === undefined ? {} : { timeout: options.timeout }),
            persistent: prepared.persistent,
          })
          return {
            connection: connectionFor(sandbox),
            state: { name: sandbox.name } satisfies VercelState,
          }
        },
        resume: async (_ctx, _artifact, state) => {
          const client = await clientOf()
          const saved = stateOf(state)
          try {
            return connectionFor(await client.get({ name: saved.name, resume: true }))
          } catch {
            throw new SandboxSessionGoneError(`The sandbox ${saved.name} no longer exists`)
          }
        },
        onSessionEnd: async (_ctx, state) => {
          const saved = state === null ? undefined : stateOf(state)
          const sandbox = saved === undefined ? undefined : live.get(saved.name)
          if (saved === undefined || sandbox === undefined) return
          live.delete(saved.name)
          await sandbox.stop()
        },
        onSessionIdle: async (_ctx, state) => {
          const saved = state === null ? undefined : stateOf(state)
          const sandbox = saved === undefined ? undefined : live.get(saved.name)
          if (saved === undefined || sandbox === undefined) return
          live.delete(saved.name)
          await sandbox.stop()
        },
      }
    },
  })
}
