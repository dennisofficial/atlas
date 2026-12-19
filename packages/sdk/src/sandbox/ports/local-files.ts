import { existsSync } from 'node:fs'
import {
  chmod,
  chown,
  mkdir,
  readdir,
  readFile,
  readlink,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'

import { FileSystemPort, type FileStat, type FileSystemEntry } from '@dltech/atlas-core'

import { matchesGlob } from '../../prebuilt/glob'
import { PathOutsideRootError } from '../../prebuilt/paths'

const filesUnder = async (root: string, signal?: AbortSignal): Promise<readonly string[]> => {
  const entries = await readdir(root, { recursive: true, withFileTypes: true })
  const files: string[] = []
  for (const entry of entries) {
    signal?.throwIfAborted()
    if (entry.isFile()) files.push(join(entry.parentPath ?? root, entry.name))
  }
  return files
}

const insideOf = (root: string, target: string): boolean =>
  target === root || target.startsWith(`${root}${sep}`)

const nearestExisting = (target: string): string => {
  let probe = target
  while (!existsSync(probe)) {
    const parent = dirname(probe)
    if (parent === probe) return probe
    probe = parent
  }
  return probe
}

const resolveInside = async (root: string, path: string): Promise<string> => {
  const absoluteRoot = resolve(root)
  const target = resolve(path)
  if (!insideOf(absoluteRoot, target)) throw new PathOutsideRootError(path, absoluteRoot)
  const realRoot = await realpath(absoluteRoot)
  const realTarget = await realpath(nearestExisting(target))
  if (!insideOf(realRoot, realTarget)) throw new PathOutsideRootError(path, absoluteRoot)
  return target
}

export type LocalFileSystemOptions = {
  /** Refuse a path that leaves this root, including through a symlink. */
  readonly root?: string | undefined
  /** Give every file written through this port to this user. Applies only when the process is root. */
  readonly chown?: { readonly uid: number; readonly gid: number } | undefined
}

/** A `FileSystemPort` over `node:fs`. This is the filesystem the SDK uses by default. */
export class LocalFileSystemPort extends FileSystemPort {
  constructor(private readonly options: LocalFileSystemOptions = {}) {
    super()
  }

  private target(path: string): Promise<string> {
    return this.options.root === undefined
      ? Promise.resolve(path)
      : resolveInside(this.options.root, path)
  }

  async stat(args: { path: string }): Promise<FileStat> {
    return await stat(await this.target(args.path))
  }

  async readLink(args: { path: string }): Promise<string | null> {
    const target = await this.target(args.path)
    return await readlink(target).catch(() => null)
  }

  async readFile(args: { path: string }): Promise<string> {
    return readFile(await this.target(args.path), 'utf8')
  }

  async readBytes(args: { path: string }): Promise<Uint8Array> {
    return await readFile(await this.target(args.path))
  }

  async writeFile(args: {
    path: string
    content: string | Uint8Array
    mode?: number
    atomic?: boolean
  }): Promise<void> {
    const path = await this.target(args.path)
    const target = args.atomic === true ? `${path}.tmp-${process.pid}` : path
    await writeFile(target, args.content, {
      ...(typeof args.content === 'string' ? { encoding: 'utf8' as const } : {}),
      ...(args.mode === undefined ? {} : { mode: args.mode }),
    })
    if (args.atomic === true) await rename(target, path)
    if (args.mode !== undefined) await chmod(path, args.mode)
    if (this.options.chown !== undefined && process.getuid?.() === 0) {
      await chown(path, this.options.chown.uid, this.options.chown.gid)
    }
  }

  async removeFile(args: { path: string }): Promise<void> {
    await rm(await this.target(args.path), { force: true })
  }

  async mkdir(args: { path: string }): Promise<void> {
    await mkdir(await this.target(args.path), { recursive: true })
  }

  async rename(args: { from: string; to: string }): Promise<void> {
    await rename(await this.target(args.from), await this.target(args.to))
  }

  async readDirectory(args: { path: string }): Promise<readonly FileSystemEntry[]> {
    return readdir(await this.target(args.path), { withFileTypes: true })
  }

  async glob(args: {
    pattern: string
    cwd: string
    dot?: boolean
    signal?: AbortSignal
  }): Promise<readonly string[]> {
    const cwd = await this.target(args.cwd)
    const files = await filesUnder(cwd, args.signal)
    return files.filter((file) => {
      const path = relative(cwd, file).split('\\').join('/')
      if (args.dot !== true && path.split('/').some((part) => part.startsWith('.'))) return false
      return matchesGlob({ glob: args.pattern, path })
    })
  }
}
