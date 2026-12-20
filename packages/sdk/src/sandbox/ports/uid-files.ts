import { spawn, type ChildProcess } from 'node:child_process'
import { relative } from 'node:path'

import { FileSystemPort, type FileStat, type FileSystemEntry } from '@dltech/atlas-core'

import { matchesGlob } from '../../prebuilt/glob'
import { PathOutsideRootError } from '../../prebuilt/paths'
import type { CommandPrefix } from './local-process'
import { UID_WORKER_ENV, UID_WORKER_SCRIPT } from './uid-worker'
import { unrefOf } from './unref'

const DEFAULT_PATH = '/usr/local/bin:/usr/bin:/bin'
const DEFAULT_TIMEOUT_MS = 30_000
const READY_TIMEOUT_MS = 10_000

type WorkerStat = {
  readonly size: number
  readonly mode: number
  readonly mtimeMs: number
  readonly file: boolean
  readonly directory: boolean
}

type WorkerEntry = { readonly name: string; readonly file: boolean; readonly directory: boolean }

type WorkerError = {
  readonly message: string
  readonly code?: string
  readonly path?: string
  readonly root?: string
}

type WorkerReply =
  | { readonly ready: true }
  | { readonly id: string; readonly ok: true; readonly result: unknown }
  | { readonly id: string; readonly ok: false; readonly error: WorkerError }

type Pending = {
  readonly resolve: (value: unknown) => void
  readonly reject: (error: Error) => void
  readonly timer: ReturnType<typeof setTimeout>
}

export type UidFileSystemOptions = {
  /** The only writable root. */
  readonly root: string
  /** Extra roots this port may read, never write. */
  readonly readRoots?: readonly string[] | undefined
  /** Rewrites the worker command, for example into a `setpriv` wrapper. */
  readonly prefix?: CommandPrefix | undefined
  /** Extra environment for the worker. The worker's own configuration always wins. */
  readonly env?: Record<string, string> | undefined
  /** Fails one call that the worker does not answer. Defaults to 30 seconds. */
  readonly timeoutMs?: number | undefined
}

const errorOf = (error: WorkerError): Error => {
  if (error.code === 'EPATHOUTSIDE' && error.path !== undefined && error.root !== undefined) {
    return new PathOutsideRootError(error.path, error.root)
  }
  return Object.assign(new Error(error.message), {
    code: error.code,
  })
}

const fileStatOf = (stat: WorkerStat): FileStat => ({
  size: stat.size,
  mode: stat.mode,
  mtimeMs: stat.mtimeMs,
  isFile: () => stat.file,
  isDirectory: () => stat.directory,
})

const entriesOf = (entries: readonly WorkerEntry[]): readonly FileSystemEntry[] =>
  entries.map((entry) => ({
    name: entry.name,
    isFile: () => entry.file,
    isDirectory: () => entry.directory,
  }))

/** A `FileSystemPort` whose every call runs in a long-lived child process as the sandbox uid. */
export class UidFileSystemPort extends FileSystemPort {
  readonly readRoots: readonly string[]
  private child: ChildProcess | undefined
  private ready: Promise<ChildProcess> | undefined
  private readonly pending = new Map<string, Pending>()
  private buffer = ''
  private nextId = 1
  private disposed = false

  constructor(private readonly options: UidFileSystemOptions) {
    super()
    this.readRoots = options.readRoots ?? []
  }

  async stat(args: { path: string }): Promise<FileStat> {
    return fileStatOf((await this.call('stat', { path: args.path })) as WorkerStat)
  }

  async readLink(args: { path: string }): Promise<string | null> {
    return (await this.call('readLink', { path: args.path })) as string | null
  }

  async readFile(args: { path: string }): Promise<string> {
    return (await this.call('readFile', { path: args.path })) as string
  }

  async readBytes(args: { path: string }): Promise<Uint8Array> {
    const encoded = (await this.call('readBytes', { path: args.path })) as string
    return new Uint8Array(Buffer.from(encoded, 'base64'))
  }

  async writeFile(args: {
    path: string
    content: string | Uint8Array
    mode?: number
    atomic?: boolean
  }): Promise<void> {
    const bytes = typeof args.content !== 'string'
    await this.call('writeFile', {
      path: args.path,
      content: bytes ? Buffer.from(args.content as Uint8Array).toString('base64') : args.content,
      base64: bytes,
      ...(args.mode === undefined ? {} : { mode: args.mode }),
      ...(args.atomic === undefined ? {} : { atomic: args.atomic }),
    })
  }

  async removeFile(args: { path: string }): Promise<void> {
    await this.call('removeFile', { path: args.path })
  }

  async mkdir(args: { path: string }): Promise<void> {
    await this.call('mkdir', { path: args.path })
  }

  async rename(args: { from: string; to: string }): Promise<void> {
    await this.call('rename', { from: args.from, to: args.to })
  }

  async readDirectory(args: { path: string }): Promise<readonly FileSystemEntry[]> {
    return entriesOf((await this.call('readDirectory', { path: args.path })) as WorkerEntry[])
  }

  async glob(args: {
    pattern: string
    cwd: string
    dot?: boolean
    signal?: AbortSignal
  }): Promise<readonly string[]> {
    const files = (await this.call('glob', { cwd: args.cwd }, args.signal)) as string[]
    return files.filter((file) => {
      const path = relative(args.cwd, file).split('\\').join('/')
      if (args.dot !== true && path.split('/').some((part) => part.startsWith('.'))) return false
      return matchesGlob({ glob: args.pattern, path })
    })
  }

  /** Ends the worker. Every later call fails. */
  dispose(): void {
    this.disposed = true
    const child = this.child
    this.fail(new Error('the file system worker is closed'))
    child?.stdin?.end()
    child?.kill('SIGKILL')
  }

  private start(): Promise<ChildProcess> {
    if (this.disposed) return Promise.reject(new Error('the file system worker is closed'))
    if (this.ready !== undefined) return this.ready
    this.buffer = ''
    const command =
      this.options.prefix === undefined
        ? { file: process.execPath, argv: ['-e', UID_WORKER_SCRIPT] }
        : this.options.prefix([process.execPath, '-e', UID_WORKER_SCRIPT])
    const child = spawn(command.file, [...command.argv], {
      cwd: this.options.root,
      env: {
        PATH: DEFAULT_PATH,
        HOME: this.options.root,
        ...this.options.env,
        [UID_WORKER_ENV]: JSON.stringify({
          root: this.options.root,
          readRoots: this.readRoots,
        }),
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    this.child = child
    child.stdout?.setEncoding('utf8')
    child.stdout?.on('data', (chunk: string) => this.receive(chunk))
    child.stdin?.on('error', () => undefined)
    const handleEnd = (error: Error) => {
      if (this.child === child) this.fail(error)
    }
    child.on('error', handleEnd)
    child.on('exit', (code) => handleEnd(new Error(`the file system worker exited ${code ?? 1}`)))
    this.ready = new Promise<ChildProcess>((resolve, reject) => {
      const timer = setTimeout(() => {
        const error = new Error('the file system worker did not start')
        reject(error)
        this.fail(error)
      }, READY_TIMEOUT_MS)
      child.once('spawn', () => {
        clearTimeout(timer)
        child.unref()
        unrefOf(child.stdin)
        unrefOf(child.stdout)
        unrefOf(child.stderr)
        resolve(child)
      })
      child.once('error', (error: Error) => {
        clearTimeout(timer)
        reject(error)
        this.fail(error)
      })
    })
    return this.ready
  }

  private receive(chunk: string): void {
    this.buffer += chunk
    let newline = this.buffer.indexOf('\n')
    while (newline !== -1) {
      const line = this.buffer.slice(0, newline)
      this.buffer = this.buffer.slice(newline + 1)
      this.handleLine(line)
      newline = this.buffer.indexOf('\n')
    }
  }

  private handleLine(line: string): void {
    if (line.trim() === '') return
    let reply: WorkerReply
    try {
      reply = JSON.parse(line) as WorkerReply
    } catch {
      return
    }
    if ('ready' in reply) return
    const entry = this.pending.get(reply.id)
    if (entry === undefined) return
    this.pending.delete(reply.id)
    clearTimeout(entry.timer)
    if (reply.ok) entry.resolve(reply.result)
    else entry.reject(errorOf(reply.error))
  }

  private call(method: string, args: unknown, signal?: AbortSignal): Promise<unknown> {
    return this.start().then(
      (child) =>
        new Promise<unknown>((resolve, reject) => {
          if (signal?.aborted === true) {
            reject(new Error('the file system call was aborted'))
            return
          }
          const id = String(this.nextId++)
          const timer = setTimeout(() => {
            this.pending.delete(id)
            reject(new Error(`the file system call "${method}" timed out`))
          }, this.options.timeoutMs ?? DEFAULT_TIMEOUT_MS)
          const cancel = (): void => {
            this.pending.delete(id)
            clearTimeout(timer)
            reject(new Error('the file system call was aborted'))
          }
          signal?.addEventListener('abort', cancel, { once: true })
          this.pending.set(id, {
            resolve: (value) => {
              signal?.removeEventListener('abort', cancel)
              resolve(value)
            },
            reject: (error) => {
              signal?.removeEventListener('abort', cancel)
              reject(error)
            },
            timer,
          })
          try {
            child.stdin?.write(`${JSON.stringify({ id, method, args })}\n`)
          } catch (error) {
            this.pending.delete(id)
            clearTimeout(timer)
            reject(error instanceof Error ? error : new Error(String(error)))
          }
        }),
    )
  }

  private fail(error: Error): void {
    for (const [id, entry] of this.pending) {
      clearTimeout(entry.timer)
      entry.reject(error)
      this.pending.delete(id)
    }
    this.child = undefined
    this.ready = undefined
  }
}
