import type { ThreadId } from '../events/ids'
import type { FileStat, FileSystemEntry } from './filesystem.port'

export type FileRange = { offset: number; length: number }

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

  /** Fewer bytes than `length` come back only at the end of the file. */
  async readRange(
    args: FileRange & { path: string; threadId?: ThreadId | undefined },
  ): Promise<Uint8Array> {
    const { offset, length, ...file } = args
    return (await this.readBytes(file)).subarray(offset, offset + length)
  }

  /** The first `length` bytes, or null for a path that is not a regular file: reading a named pipe can block forever. */
  async readWithStat(args: {
    path: string
    length: number
    threadId?: ThreadId | undefined
  }): Promise<StattedFile> {
    const { length, ...file } = args
    const stats = await this.stat(file)
    return {
      stats,
      bytes: stats.isFile() ? await this.readRange({ ...file, offset: 0, length }) : null,
    }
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
