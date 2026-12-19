import { spawn, spawnSync, type ChildProcess } from 'node:child_process'

import {
  ProcessPort,
  type ProcessHandle,
  type SpawnCommand,
  type ThreadId,
} from '@dltech/atlas-core'

const webStreamOf = (stream: NodeJS.ReadableStream | null): ReadableStream<Uint8Array> =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      if (stream === null) {
        controller.close()
        return
      }
      stream.on('data', (chunk: Buffer | string) => {
        controller.enqueue(new Uint8Array(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)))
      })
      stream.on('end', () => controller.close())
      stream.on('error', (error: Error) => controller.error(error))
    },
  })

const stringEnv = (
  env: Readonly<Record<string, string | undefined>> | undefined,
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(env ?? {}).filter((entry): entry is [string, string] => entry[1] !== undefined),
  )

const processEnv = (): Record<string, string> =>
  Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    ),
  )

export type CommandPrefix = (cmd: readonly string[]) => {
  readonly file: string
  readonly argv: readonly string[]
}

export type LocalProcessOptions = {
  /** The environment every command starts from. Defaults to the process environment. */
  readonly baseEnv?: Record<string, string> | undefined
  /** Rewrites each command, for example into a `setpriv` wrapper. */
  readonly prefix?: CommandPrefix | undefined
}

const exitOf = (
  child: ChildProcess,
): {
  readonly exited: Promise<number>
  readonly terminate: () => void
} => {
  const exited = new Promise<number>((resolvePromise) => {
    child.on('close', (code) => resolvePromise(code ?? 1))
    child.on('error', () => resolvePromise(1))
  })
  const terminate = (): void => {
    if (child.pid === undefined) return
    try {
      process.kill(-child.pid, 'SIGKILL')
    } catch {
      child.kill('SIGKILL')
    }
  }
  return { exited, terminate }
}

/** A `ProcessPort` over `node:child_process`. This is how the SDK runs commands by default. */
export class LocalProcessPort extends ProcessPort {
  private readonly options: LocalProcessOptions

  constructor(options: LocalProcessOptions = {}) {
    super()
    this.options = options
  }

  spawn(args: SpawnCommand): ProcessHandle {
    const [head, ...rest] = args.cmd
    if (head === undefined) throw new Error('spawn needs a command')
    const command =
      this.options.prefix === undefined
        ? { file: head, argv: rest }
        : this.options.prefix([head, ...rest])
    const child = spawn(command.file, [...command.argv], {
      cwd: args.cwd,
      env: { ...(this.options.baseEnv ?? processEnv()), ...stringEnv(args.env) },
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    const { exited, terminate } = exitOf(child)
    const timeoutMs = args.foreground?.timeoutMs ?? args.timeoutMs
    if (timeoutMs !== undefined) setTimeout(terminate, timeoutMs).unref?.()
    return {
      stdout: webStreamOf(child.stdout),
      stderr: webStreamOf(child.stderr),
      exited,
      terminate,
    }
  }

  which(args: { command: string; threadId?: ThreadId | undefined }): string | null {
    const result = spawnSync('sh', ['-c', 'command -v -- "$1"', 'sh', args.command], {
      encoding: 'utf8',
    })
    const path = result.stdout.trim()
    return path === '' ? null : path
  }
}
