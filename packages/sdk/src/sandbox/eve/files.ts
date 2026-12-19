import { FileSystemPort, type FileStat, type FileSystemEntry } from '@dltech/atlas-core'

import { matchesGlob } from '../../prebuilt/glob'
import type { EveSession } from './index'

export const quote = (value: string): string => `'${value.replaceAll("'", `'\\''`)}'`

export const bytesOf = async (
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

export class EveFileSystemPort extends FileSystemPort {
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
