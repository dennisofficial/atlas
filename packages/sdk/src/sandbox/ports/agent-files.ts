import {
  AgentFileSystemPort,
  type FileSystemPort,
  type FileStat,
  type FileSystemEntry,
  type ThreadId,
} from '@dltech/atlas-core'
import { isAbsolute, normalize, sep } from 'node:path'

import { PathOutsideRootError } from '../../prebuilt/paths'

const insideOf = (root: string, target: string): boolean =>
  target === root || target.startsWith(`${root}${sep}`)

type Access = 'read' | 'write'

/** Presents a `FileSystemPort` as the thread-aware port the workspace tools take, confined to its roots. */
export class AgentFileSystemAdapter extends AgentFileSystemPort {
  constructor(
    private readonly files: FileSystemPort,
    private readonly root: string,
    private readonly readRoots: readonly string[] = [],
  ) {
    super()
  }

  private inside(path: string, access: Access): string {
    if (isAbsolute(path)) {
      const target = normalize(path)
      if (insideOf(this.root, target)) return target
      if (access === 'read' && this.readRoots.some((root) => insideOf(normalize(root), target))) {
        return target
      }
      throw new PathOutsideRootError(path, this.root)
    }
    if (path.startsWith('..')) throw new PathOutsideRootError(path, this.root)
    return normalize(`${this.root}${sep}${path}`)
  }

  stat(args: { path: string; threadId?: ThreadId | undefined }): Promise<FileStat> {
    return this.files.stat({ path: this.inside(args.path, 'read') })
  }

  readLink(args: { path: string; threadId?: ThreadId | undefined }): Promise<string | null> {
    return this.files.readLink({ path: this.inside(args.path, 'read') })
  }

  readFile(args: { path: string; threadId?: ThreadId | undefined }): Promise<string> {
    return this.files.readFile({ path: this.inside(args.path, 'read') })
  }

  readBytes(args: { path: string; threadId?: ThreadId | undefined }): Promise<Uint8Array> {
    return this.files.readBytes({ path: this.inside(args.path, 'read') })
  }

  writeFile(args: {
    path: string
    content: string | Uint8Array
    mode?: number | undefined
    threadId?: ThreadId | undefined
  }): Promise<void> {
    return this.files.writeFile({
      path: this.inside(args.path, 'write'),
      content: args.content,
      ...(args.mode === undefined ? {} : { mode: args.mode }),
    })
  }

  removeFile(args: { path: string; threadId?: ThreadId | undefined }): Promise<void> {
    return this.files.removeFile({ path: this.inside(args.path, 'write') })
  }

  mkdir(args: { path: string; threadId?: ThreadId | undefined }): Promise<void> {
    return this.files.mkdir({ path: this.inside(args.path, 'write') })
  }

  rename(args: { from: string; to: string; threadId?: ThreadId | undefined }): Promise<void> {
    return this.files.rename({
      from: this.inside(args.from, 'write'),
      to: this.inside(args.to, 'write'),
    })
  }

  readDirectory(args: {
    path: string
    threadId?: ThreadId | undefined
  }): Promise<readonly FileSystemEntry[]> {
    return this.files.readDirectory({ path: this.inside(args.path, 'read') })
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
      cwd: this.inside(args.cwd, 'read'),
      ...(args.dot === undefined ? {} : { dot: args.dot }),
      ...(args.signal === undefined ? {} : { signal: args.signal }),
    })
  }
}
