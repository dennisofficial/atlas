import {
  AgentFileSystemPort,
  type FileSystemPort,
  type FileStat,
  type FileSystemEntry,
  type ThreadId,
} from '@dltech/atlas-core'
import { isAbsolute, normalize, sep } from 'node:path'

import { PathOutsideRootError } from '../../prebuilt/paths'

/** Presents a `FileSystemPort` as the thread-aware port the workspace tools take, confined to one root. */
export class AgentFileSystemAdapter extends AgentFileSystemPort {
  constructor(
    private readonly files: FileSystemPort,
    private readonly root: string,
  ) {
    super()
  }

  private inside(path: string): string {
    if (isAbsolute(path)) {
      const target = normalize(path)
      if (target !== this.root && !target.startsWith(`${this.root}${sep}`)) {
        throw new PathOutsideRootError(path, this.root)
      }
      return target
    }
    return path.startsWith('..') ? this.outside(path) : normalize(`${this.root}${sep}${path}`)
  }

  private outside(path: string): never {
    throw new PathOutsideRootError(path, this.root)
  }

  stat(args: { path: string; threadId?: ThreadId | undefined }): Promise<FileStat> {
    return this.files.stat({ path: this.inside(args.path) })
  }

  readLink(args: { path: string; threadId?: ThreadId | undefined }): Promise<string | null> {
    return this.files.readLink({ path: this.inside(args.path) })
  }

  readFile(args: { path: string; threadId?: ThreadId | undefined }): Promise<string> {
    return this.files.readFile({ path: this.inside(args.path) })
  }

  readBytes(args: { path: string; threadId?: ThreadId | undefined }): Promise<Uint8Array> {
    return this.files.readBytes({ path: this.inside(args.path) })
  }

  writeFile(args: {
    path: string
    content: string | Uint8Array
    mode?: number | undefined
    threadId?: ThreadId | undefined
  }): Promise<void> {
    return this.files.writeFile({
      path: this.inside(args.path),
      content: args.content,
      ...(args.mode === undefined ? {} : { mode: args.mode }),
    })
  }

  removeFile(args: { path: string; threadId?: ThreadId | undefined }): Promise<void> {
    return this.files.removeFile({ path: this.inside(args.path) })
  }

  mkdir(args: { path: string; threadId?: ThreadId | undefined }): Promise<void> {
    return this.files.mkdir({ path: this.inside(args.path) })
  }

  rename(args: { from: string; to: string; threadId?: ThreadId | undefined }): Promise<void> {
    return this.files.rename({ from: this.inside(args.from), to: this.inside(args.to) })
  }

  readDirectory(args: {
    path: string
    threadId?: ThreadId | undefined
  }): Promise<readonly FileSystemEntry[]> {
    return this.files.readDirectory({ path: this.inside(args.path) })
  }

  glob(args: {
    pattern: string
    cwd: string
    dot?: boolean | undefined
    signal?: AbortSignal | undefined
    threadId?: ThreadId | undefined
  }): Promise<readonly string[]> {
    return this.files.glob({
      pattern: args.pattern,
      cwd: this.inside(args.cwd),
      ...(args.dot === undefined ? {} : { dot: args.dot }),
      ...(args.signal === undefined ? {} : { signal: args.signal }),
    })
  }
}
