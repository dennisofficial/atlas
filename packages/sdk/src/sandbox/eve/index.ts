import {
  FileSystemPort,
  ProcessPort,
  type FileStat,
  type FileSystemEntry,
  type ProcessHandle,
  type SpawnCommand,
  type ThreadId,
} from '@dltech/atlas-core'
import { AgentSandboxProvider } from '@dltech/atlas-pods/sandbox/agent-sandbox-provider'
import type {
  SandboxOpenOptions,
  SandboxRuntime,
  SandboxState,
  SandboxStopOptions,
} from '@dltech/atlas-pods/sandbox/agent-sandbox-provider'

import { matchesGlob } from '../../prebuilt/glob'

export type EveProcess = {
  readonly stdout: ReadableStream<Uint8Array>
  readonly stderr: ReadableStream<Uint8Array>
  wait(): PromiseLike<{ readonly exitCode: number }>
  kill(): PromiseLike<void>
}

export type EveSession = {
  run(options: {
    readonly command: string
    readonly workingDirectory?: string | undefined
    readonly env?: Record<string, string> | undefined
    readonly signal?: AbortSignal | undefined
  }): PromiseLike<{ readonly exitCode: number; readonly stdout: string; readonly stderr: string }>
  spawn(options: {
    readonly command: string
    readonly workingDirectory?: string | undefined
    readonly env?: Record<string, string> | undefined
    readonly signal?: AbortSignal | undefined
  }): PromiseLike<EveProcess>
  readFile(options: {
    readonly path: string
    readonly signal?: AbortSignal | undefined
  }): PromiseLike<ReadableStream<Uint8Array> | null>
  readBinaryFile(options: {
    readonly path: string
    readonly signal?: AbortSignal | undefined
  }): PromiseLike<Uint8Array | null>
  writeFiles(options: {
    readonly files: readonly { readonly path: string; readonly content: Uint8Array }[]
  }): PromiseLike<void>
  readTextFile(options: { readonly path: string }): PromiseLike<string | null>
  writeTextFile(options: { readonly path: string; readonly content: string }): PromiseLike<void>
  removePath(options: {
    readonly path: string
    readonly force?: boolean | undefined
    readonly recursive?: boolean | undefined
  }): PromiseLike<void>
  resolvePath(path: string): string
  stop(): PromiseLike<void>
  delete?(): PromiseLike<void>
}

export type EveEnvironment = {
  open(...args: never[]): PromiseLike<EveSession>
}

/** The shape `defineSandboxProvider` returns in eve. */
export type EveSandboxProvider = {
  readonly name: string
  readonly stateProtocolVersion?: number | undefined
  environment(options?: never): EveEnvironment
}

const quote = (value: string): string => `'${value.replaceAll("'", `'\\''`)}'`

const bytesOf = async (
  value: Uint8Array | ReadableStream<Uint8Array> | null,
): Promise<Uint8Array | null> => {
  if (value === null || value instanceof Uint8Array) return value
  const chunks: Uint8Array[] = []
  let total = 0
  const reader = value.getReader()
  for (;;) {
    const next = await reader.read()
    if (next.done) break
    chunks.push(next.value)
    total += next.value.length
  }
  const joined = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    joined.set(chunk, offset)
    offset += chunk.length
  }
  return joined
}

class EveProcessPort extends ProcessPort {
  constructor(private readonly session: EveSession) {
    super()
  }

  spawn(args: SpawnCommand): ProcessHandle {
    const [head, ...rest] = args.cmd
    const command = [head ?? 'bash', ...rest].map(quote).join(' ')
    let process: EveProcess | undefined
    const started = Promise.resolve(
      this.session.spawn({
        command,
        workingDirectory: args.cwd,
        ...(args.env === undefined
          ? {}
          : {
              env: Object.fromEntries(
                Object.entries(args.env).filter(
                  (entry): entry is [string, string] => entry[1] !== undefined,
                ),
              ),
            }),
      }),
    )
    const stdout = new ReadableStream<Uint8Array>({
      start(controller) {
        void started
          .then((value) => {
            process = value
            return value.stdout.pipeTo(
              new WritableStream({ write: (chunk) => controller.enqueue(chunk) }),
            )
          })
          .then(() => controller.close())
          .catch((error: unknown) => controller.error(error))
      },
    })
    const stderr = new ReadableStream<Uint8Array>({
      start(controller) {
        void started
          .then((value) =>
            value.stderr.pipeTo(
              new WritableStream({ write: (chunk) => controller.enqueue(chunk) }),
            ),
          )
          .then(() => controller.close())
          .catch((error: unknown) => controller.error(error))
      },
    })
    return {
      stdout,
      stderr,
      exited: started.then((value) => value.wait()).then((result) => result.exitCode),
      terminate: () => {
        void process?.kill()
      },
    }
  }

  which(args: { command: string; threadId?: ThreadId | undefined }): string | null {
    return args.command
  }
}

class EveFileSystemPort extends FileSystemPort {
  constructor(
    private readonly session: EveSession,
    private readonly root: string,
  ) {
    super()
  }

  private run(command: string): PromiseLike<{
    readonly exitCode: number
    readonly stdout: string
    readonly stderr: string
  }> {
    return this.session.run({ command, workingDirectory: this.root })
  }

  async stat(args: { path: string }): Promise<FileStat> {
    const result = await this.run(`stat -c '%F|%s|%f|%Y' -- ${quote(args.path)} 2>/dev/null`)
    if (result.exitCode !== 0) throw new Error(`no such file: ${args.path}`)
    const [kind, size, mode, mtime] = result.stdout.trim().split('|')
    const file = kind === 'regular file'
    return {
      size: Number(size ?? 0),
      mode: Number.parseInt(mode ?? '0', 16),
      mtimeMs: Number(mtime ?? 0) * 1000,
      isFile: () => file,
      isDirectory: () => kind === 'directory',
    }
  }

  async readLink(args: { path: string }): Promise<string | null> {
    const result = await this.run(`readlink -- ${quote(args.path)}`)
    return result.exitCode === 0 && result.stdout !== '' ? result.stdout.trim() : null
  }

  async readFile(args: { path: string }): Promise<string> {
    const text = await this.session.readTextFile({ path: args.path })
    if (text === null) throw new Error(`no such file: ${args.path}`)
    return text
  }

  async readBytes(args: { path: string }): Promise<Uint8Array> {
    const bytes = await bytesOf(await this.session.readBinaryFile({ path: args.path }))
    if (bytes === null) throw new Error(`no such file: ${args.path}`)
    return bytes
  }

  async writeFile(args: {
    path: string
    content: string | Uint8Array
    mode?: number
    atomic?: boolean
  }): Promise<void> {
    const content =
      typeof args.content === 'string' ? new TextEncoder().encode(args.content) : args.content
    await this.session.writeFiles({ files: [{ path: args.path, content }] })
    if (args.mode !== undefined) {
      await this.run(`chmod ${args.mode.toString(8)} -- ${quote(args.path)}`)
    }
  }

  async removeFile(args: { path: string }): Promise<void> {
    await this.session.removePath({ path: args.path, force: true })
  }

  async mkdir(args: { path: string }): Promise<void> {
    await this.run(`mkdir -p -- ${quote(args.path)}`)
  }

  async rename(args: { from: string; to: string }): Promise<void> {
    await this.run(`mv -- ${quote(args.from)} ${quote(args.to)}`)
  }

  async readDirectory(args: { path: string }): Promise<readonly FileSystemEntry[]> {
    const result = await this.run(
      `find ${quote(args.path)} -maxdepth 1 -mindepth 1 -printf '%f\\t%y\\n'`,
    )
    if (result.exitCode !== 0) return []
    return result.stdout
      .split('\n')
      .filter((line) => line !== '')
      .map((line) => {
        const [name, type] = line.split('\t')
        return {
          name: name ?? '',
          isFile: () => type === 'f',
          isDirectory: () => type === 'd',
        }
      })
  }

  async glob(args: {
    pattern: string
    cwd: string
    dot?: boolean
    signal?: AbortSignal
  }): Promise<readonly string[]> {
    const result = await this.run(`find ${quote(args.cwd)} -type f`)
    if (result.exitCode !== 0) return []
    return result.stdout
      .split('\n')
      .filter((path) => path !== '')
      .filter((path) => {
        const relative = path.startsWith(`${args.cwd}/`) ? path.slice(args.cwd.length + 1) : path
        if (args.dot !== true && relative.split('/').some((part) => part.startsWith('.'))) {
          return false
        }
        return matchesGlob({ glob: args.pattern, path: relative })
      })
  }
}

class EveSandbox extends AgentSandboxProvider {
  readonly name: string
  private readonly live = new Map<string, EveSession>()

  constructor(private readonly provider: EveSandboxProvider) {
    super()
    this.name = provider.name
  }

  private async open(args: SandboxOpenOptions): Promise<SandboxRuntime> {
    const session = await this.provider.environment().open()
    this.live.set(args.sessionId, session)
    const root = session.resolvePath('.')
    return {
      sessionId: args.sessionId,
      workspaceRoot: root,
      files: new EveFileSystemPort(session, root),
      processes: new EveProcessPort(session),
    }
  }

  async start(args: SandboxOpenOptions): Promise<{
    readonly runtime: SandboxRuntime
    readonly state: SandboxState
  }> {
    return { runtime: await this.open(args), state: { sessionId: args.sessionId } }
  }

  async resume(
    args: SandboxOpenOptions & { readonly state: SandboxState },
  ): Promise<SandboxRuntime> {
    return this.open(args)
  }

  override async stop(args: SandboxStopOptions): Promise<void> {
    const session = this.live.get(args.sessionId)
    if (session === undefined) return
    this.live.delete(args.sessionId)
    await session.stop()
  }

  override async delete(args: SandboxStopOptions): Promise<void> {
    const session = this.live.get(args.sessionId)
    if (session === undefined) return
    this.live.delete(args.sessionId)
    if (session.delete !== undefined) await session.delete()
    else await session.stop()
  }
}

/** Wrap an eve `defineSandboxProvider` provider so the SDK runs it on its own ports. */
export const fromEveSandbox = (provider: EveSandboxProvider): AgentSandboxProvider =>
  new EveSandbox(provider)
