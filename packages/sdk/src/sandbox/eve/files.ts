import { FileSystemPort, type FileStat, type FileSystemEntry } from '@dltech/atlas-core'

import { matchesGlob } from '../../prebuilt/glob'
import { missingPathError } from '../ports/missing'
import { bytesOf, quote, runChecked, runCommand } from './connection'
import type { EveSandboxConnection } from './types'

export class EveFileSystemPort extends FileSystemPort {
  constructor(
    private readonly connection: EveSandboxConnection,
    private readonly root: string,
  ) {
    super()
  }

  private run(command: string): Promise<{ exitCode: number; stdout: string; stderr: string }> {
    return runCommand({ connection: this.connection, command, workingDirectory: this.root })
  }

  async stat(args: { path: string }): Promise<FileStat> {
    const result = await this.run(`stat -c '%F|%s|%f|%Y' -- ${quote(args.path)} 2>/dev/null`)
    if (result.exitCode !== 0) throw missingPathError(args.path)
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
    return new TextDecoder().decode(await this.readBytes(args))
  }

  async readBytes(args: { path: string }): Promise<Uint8Array> {
    const bytes = await bytesOf(await this.connection.readFile({ path: args.path }))
    if (bytes === null) throw missingPathError(args.path)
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
    await this.connection.writeFiles({ files: [{ path: args.path, content }] })
    if (args.mode !== undefined) {
      await runChecked({
        connection: this.connection,
        what: `chmod ${args.path}`,
        command: `chmod ${args.mode.toString(8)} -- ${quote(args.path)}`,
        workingDirectory: this.root,
      })
    }
  }

  async removeFile(args: { path: string }): Promise<void> {
    await this.connection.removePath({ path: args.path, force: true })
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
    args.signal?.throwIfAborted()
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

  private async mutate(what: string, command: string): Promise<void> {
    await runChecked({
      connection: this.connection,
      what,
      command,
      workingDirectory: this.root,
    })
  }
}
