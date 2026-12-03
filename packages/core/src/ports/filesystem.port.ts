export type FileStat = {
  readonly size: number
  readonly mode: number
  readonly mtimeMs: number
  isFile(): boolean
  isDirectory(): boolean
}

export type FileSystemEntry = {
  readonly name: string
  isFile(): boolean
  isDirectory(): boolean
}

export abstract class FileSystemPort {
  abstract stat(args: { path: string }): Promise<FileStat>

  /** Leaf symlink target (relative links unresolved), or null when the path is not a symlink. */
  abstract readLink(args: { path: string }): Promise<string | null>

  abstract readFile(args: { path: string }): Promise<string>

  abstract readBytes(args: { path: string }): Promise<Uint8Array>

  /**
   * One byte read producing the backend's existing lossy decode plus a strict UTF-8 decode.
   * Implementations reproduce their own readFile behavior for `text`; `strict` is null when the
   * bytes are not valid UTF-8. Backends own decoding so tools never choose per-backend rules.
   */
  abstract readTextForEdit(args: { path: string }): Promise<{ text: string; strict: string | null }>

  abstract writeFile(args: {
    path: string
    content: string | Uint8Array
    mode?: number
    atomic?: boolean
  }): Promise<void>

  abstract removeFile(args: { path: string }): Promise<void>

  abstract mkdir(args: { path: string }): Promise<void>

  abstract rename(args: { from: string; to: string }): Promise<void>

  abstract readDirectory(args: { path: string }): Promise<readonly FileSystemEntry[]>

  abstract glob(args: {
    pattern: string
    cwd: string
    dot?: boolean
    signal?: AbortSignal
  }): Promise<readonly string[]>
}
