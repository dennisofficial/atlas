import type { ThreadId } from '../events/ids'
import { EFileContent, fileContentOf, type FileContent } from '../files/file-content'
import type { LineRange } from '../files/line-scan'
import type { FileStat, FileSystemEntry } from './filesystem.port'

export type LineRead = { readonly stats: FileStat; readonly content: FileContent }

export abstract class AgentFileSystemPort {
  abstract stat(args: { path: string; threadId?: ThreadId | undefined }): Promise<FileStat>

  /** Leaf symlink target (relative links unresolved), or null when the path is not a symlink. */
  abstract readLink(args: { path: string; threadId?: ThreadId | undefined }): Promise<string | null>

  abstract readFile(args: { path: string; threadId?: ThreadId | undefined }): Promise<string>

  abstract readBytes(args: { path: string; threadId?: ThreadId | undefined }): Promise<Uint8Array>

  /** The default reads the whole file, so a port over a link overrides it to send only the lines. */
  async readLines(
    args: LineRange & { path: string; threadId?: ThreadId | undefined },
  ): Promise<LineRead> {
    const { firstLine, limit, ...file } = args
    const stats = await this.stat(file)
    if (!stats.isFile()) return { stats, content: { kind: EFileContent.NotAFile } }
    const bytes = await this.readBytes(file)
    return { stats, content: fileContentOf({ bytes, range: { firstLine, limit } }) }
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
