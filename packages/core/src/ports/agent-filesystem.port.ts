import type { ThreadId } from '../events/ids'
import type { FileStat, FileSystemEntry } from './filesystem.port'

export type StattedFile = {
  readonly stats: FileStat
  readonly bytes: Uint8Array | null
}

export abstract class AgentFileSystemPort {
  abstract stat(args: { path: string; threadId?: ThreadId | undefined }): Promise<FileStat>

  /** Leaf symlink target (relative links unresolved), or null when the path is not a symlink. */
  abstract readLink(args: { path: string; threadId?: ThreadId | undefined }): Promise<string | null>

  abstract readFile(args: { path: string; threadId?: ThreadId | undefined }): Promise<string>

  abstract readBytes(args: { path: string; threadId?: ThreadId | undefined }): Promise<Uint8Array>

  /** Bytes are null for a path that is not a regular file: reading a named pipe can block forever. */
  async readWithStat(args: {
    path: string
    threadId?: ThreadId | undefined
  }): Promise<StattedFile> {
    const stats = await this.stat(args)
    return { stats, bytes: stats.isFile() ? await this.readBytes(args) : null }
  }

  abstract writeFile(args: {
    path: string
    content: string | Uint8Array
    mode?: number | undefined
    threadId?: ThreadId | undefined
  }): Promise<void>

  abstract removeFile(args: { path: string; threadId?: ThreadId | undefined }): Promise<void>

  abstract mkdir(args: { path: string; threadId?: ThreadId | undefined }): Promise<void>

  abstract rename(args: {
    from: string
    to: string
    threadId?: ThreadId | undefined
  }): Promise<void>

  abstract readDirectory(args: {
    path: string
    threadId?: ThreadId | undefined
  }): Promise<readonly FileSystemEntry[]>

  abstract glob(args: {
    pattern: string
    cwd: string
    dot?: boolean | undefined
    signal?: AbortSignal | undefined
    threadId?: ThreadId | undefined
  }): Promise<readonly string[]>
}
