import {
  FileSystemPort,
  ProcessPort,
  type FileStat,
  type FileSystemEntry,
  type ProcessHandle,
  type SpawnCommand,
  type ThreadId,
} from '@dltech/atlas-core'

import { matchesGlob } from '../../prebuilt/glob'
import { missingPathError } from '../ports/missing'
import type { VercelCommand, VercelSandboxInstance } from './types'

type LogLine = { readonly stream: 'stdout' | 'stderr'; readonly data: string }

const quote = (value: string): string => `'${value.replaceAll("'", `'\\''`)}'`

const collectCommand = async (
  command: VercelCommand,
): Promise<{ code: number; out: string; err: string }> => {
  let out = ''
  let err = ''
  try {
    for await (const line of command.logs()) {
      if (line.stream === 'stdout') out += line.data
      else err += line.data
    }
  } catch {}
  return { code: (await command.wait()).exitCode, out, err }
}

class VercelProcessPort extends ProcessPort {
  constructor(private readonly sandbox: VercelSandboxInstance) {
    super()
  }

  spawn(args: SpawnCommand): ProcessHandle {
    const encoder = new TextEncoder()
    let out: ReadableStreamDefaultController<Uint8Array> | undefined
    let err: ReadableStreamDefaultController<Uint8Array> | undefined
    let pending: LogLine[] = []
    let command: VercelCommand | undefined
    let terminating = false
    const write = (line: LogLine): void => {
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
    const [head, ...rest] = args.cmd
    const exited = (async () => {
      try {
        command = await this.sandbox.runCommand({
          cmd: head ?? 'bash',
          args: rest,
          cwd: args.cwd,
          ...(args.env === undefined
            ? {}
            : {
                env: Object.fromEntries(
                  Object.entries(args.env).filter(
                    (entry): entry is [string, string] => entry[1] !== undefined,
                  ),
                ),
              }),
          detached: true,
        })
        if (terminating) await command.kill()
        try {
          for await (const line of command.logs()) write(line)
        } catch {}
        return (await command.wait()).exitCode
      } catch {
        return 1
      } finally {
        out?.close()
        err?.close()
      }
    })()
    return {
      stdout,
      stderr,
      exited,
      terminate: () => {
        terminating = true
        void command?.kill()
      },
    }
  }

  which(args: { command: string; threadId?: ThreadId | undefined }): string | null {
    return null
  }
}

type VercelInfo = {
  readonly kind: 'file' | 'directory' | 'other'
  readonly size: number
  readonly mode: number
  readonly mtimeMs: number
}

class VercelFileSystemPort extends FileSystemPort {
  constructor(
    private readonly sandbox: VercelSandboxInstance,
    private readonly root: string,
  ) {
    super()
  }

  private async run(command: string): Promise<{ code: number; out: string; err: string }> {
    const started = await this.sandbox.runCommand({
      cmd: 'bash',
      args: ['-lc', command],
      cwd: this.root,
    })
    return collectCommand(started)
  }

  private async mutate(what: string, command: string): Promise<void> {
    const result = await this.run(command)
    if (result.code === 0) return
    const reason = result.err.trim() === '' ? `exit code ${result.code}` : result.err.trim()
    throw new Error(`${what} failed in the sandbox: ${reason}`)
  }

  private async infoOf(path: string): Promise<VercelInfo | undefined> {
    const result = await this.run(`stat -c '%F|%s|%f|%Y' -- ${quote(path)} 2>/dev/null`)
    if (result.code !== 0) return undefined
    const [kind, size, mode, mtime] = result.out.trim().split('|')
    if (kind === undefined) return undefined
    return {
      kind: kind === 'directory' ? 'directory' : kind === 'regular file' ? 'file' : 'other',
      size: Number(size ?? 0),
      mode: Number.parseInt(mode ?? '0', 16),
      mtimeMs: Number(mtime ?? 0) * 1000,
    }
  }

  async stat(args: { path: string }): Promise<FileStat> {
    const info = await this.infoOf(args.path)
    if (info === undefined) throw missingPathError(args.path)
    return {
      size: info.size,
      mode: info.mode,
      mtimeMs: info.mtimeMs,
      isFile: () => info.kind === 'file',
      isDirectory: () => info.kind === 'directory',
    }
  }

  async readLink(args: { path: string }): Promise<string | null> {
    const result = await this.run(`readlink -- ${quote(args.path)}`)
    return result.code === 0 && result.out !== '' ? result.out.trim() : null
  }

  async readFile(args: { path: string }): Promise<string> {
    return new TextDecoder().decode(await this.readBytes(args))
  }

  async readBytes(args: { path: string }): Promise<Uint8Array> {
    const bytes = await this.sandbox.readFileToBuffer({ path: args.path })
    if (bytes === null) throw missingPathError(args.path)
    return new Uint8Array(bytes)
  }

  async writeFile(args: {
    path: string
    content: string | Uint8Array
    mode?: number
    atomic?: boolean
  }): Promise<void> {
    const content =
      typeof args.content === 'string' ? new TextEncoder().encode(args.content) : args.content
    await this.sandbox.writeFiles([{ path: args.path, content: Buffer.from(content) }])
    if (args.mode !== undefined)
      await this.mutate(
        `chmod ${args.path}`,
        `chmod ${args.mode.toString(8)} -- ${quote(args.path)}`,
      )
  }

  async removeFile(args: { path: string }): Promise<void> {
    await this.mutate(`remove ${args.path}`, `rm -f -- ${quote(args.path)}`)
  }

  async mkdir(args: { path: string }): Promise<void> {
    await this.mutate(`mkdir ${args.path}`, `mkdir -p -- ${quote(args.path)}`)
  }

  async rename(args: { from: string; to: string }): Promise<void> {
    await this.mutate(`rename ${args.from}`, `mv -- ${quote(args.from)} ${quote(args.to)}`)
  }

  async readDirectory(args: { path: string }): Promise<readonly FileSystemEntry[]> {
    const result = await this.run(
      `find ${quote(args.path)} -maxdepth 1 -mindepth 1 -printf '%f\\t%y\\n'`,
    )
    if (result.code !== 0) return []
    return result.out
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
    args.signal?.throwIfAborted()
    const result = await this.run(`find ${quote(args.cwd)} -type f -print0`)
    if (result.code !== 0) return []
    return result.out
      .split('\0')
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

export const vercelPorts = (args: {
  readonly sandbox: VercelSandboxInstance
  readonly root: string
}) => ({
  files: new VercelFileSystemPort(args.sandbox, args.root),
  processes: new VercelProcessPort(args.sandbox),
})
