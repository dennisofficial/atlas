import { existsSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import {
  chmod,
  chown,
  lstat,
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
import { dirname, join, relative, resolve } from 'node:path'

import { FileSystemPort, type FileStat, type FileSystemEntry } from '@dltech/atlas-core'

import { isPathInside } from '../../path-inside'
import { matchesGlob } from '../../prebuilt/glob'
import { PathOutsideRootError } from '../../prebuilt/paths'

const filesUnder = async (root: string, signal?: AbortSignal): Promise<readonly string[]> => {
  const files: string[] = []
  const pending = [root]
  for (let directory = pending.pop(); directory !== undefined; directory = pending.pop()) {
    signal?.throwIfAborted()
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name)
      if (entry.isFile()) files.push(path)
      else if (entry.isDirectory()) pending.push(path)
    }
  }
  return files.sort()
}

const nearestExisting = (target: string): string => {
  let probe = target
  while (!existsSync(probe)) {
    const parent = dirname(probe)
    if (parent === probe) return probe
    probe = parent
  }
  return probe
}

const resolveUnder = async (roots: readonly string[], path: string): Promise<string> => {
  const target = resolve(path)
  const realTarget = await realpath(nearestExisting(target))
  for (const root of roots) {
    const absoluteRoot = resolve(root)
    if (!isPathInside({ root: absoluteRoot, path: target })) continue
    const realRoot = await realpath(absoluteRoot)
    if (isPathInside({ root: realRoot, path: realTarget })) return target
    throw new PathOutsideRootError(path, absoluteRoot)
  }
  throw new PathOutsideRootError(path, resolve(roots[0] ?? '/'))
}

const symlinkChain = async (target: string): Promise<string> => {
  let current = target
  for (let depth = 0; depth < 40; depth += 1) {
    const info = await lstat(current).catch(() => undefined)
    if (info === undefined || !info.isSymbolicLink()) return current
    current = resolve(dirname(current), await readlink(current))
  }
  return current
}

const resolveWriteUnder = async (root: string, path: string): Promise<string> => {
  const target = resolve(path)
  const absoluteRoot = resolve(root)
  if (!isPathInside({ root: absoluteRoot, path: target })) {
    throw new PathOutsideRootError(path, absoluteRoot)
  }
  if (target === absoluteRoot) return target
  const realRoot = await realpath(absoluteRoot)
  const realParent = await realpath(nearestExisting(dirname(target)))
  if (!isPathInside({ root: realRoot, path: realParent })) {
    throw new PathOutsideRootError(path, absoluteRoot)
  }
  const realTarget = await realpath(nearestExisting(await symlinkChain(target)))
  if (!isPathInside({ root: realRoot, path: realTarget })) {
    throw new PathOutsideRootError(path, absoluteRoot)
  }
  return target
}

export type LocalFileSystemOptions = {
  /** Refuse a path that leaves this root, including through a symlink. Writes stay inside it. */
  readonly root?: string | undefined
  /** Extra roots the agent may read, never write. Each keeps the same symlink escape check. */
  readonly readRoots?: readonly string[] | undefined
  /** Give every file written through this port to this user. Applies only when the process is root. */
  readonly chown?: { readonly uid: number; readonly gid: number } | undefined
}

/** A `FileSystemPort` over `node:fs`. This is the filesystem the SDK uses by default. */
export class LocalFileSystemPort extends FileSystemPort {
  readonly readRoots: readonly string[]

  constructor(private readonly options: LocalFileSystemOptions = {}) {
    super()
    this.readRoots = options.readRoots ?? []
  }

  private target(path: string, access: 'read' | 'write' = 'read'): Promise<string> {
    if (this.options.root === undefined) return Promise.resolve(path)
    if (access === 'write') return resolveWriteUnder(this.options.root, path)
    return resolveUnder([this.options.root, ...this.readRoots], path)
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
    const path = await this.target(args.path, 'write')
    const options = {
      ...(typeof args.content === 'string' ? { encoding: 'utf8' as const } : {}),
      ...(args.mode === undefined ? {} : { mode: args.mode }),
    }
    if (args.atomic === true) {
      const temporary = `${path}.tmp-${randomBytes(8).toString('hex')}`
      await writeFile(temporary, args.content, { ...options, flag: 'wx' })
      await rename(temporary, path)
    } else {
      await writeFile(path, args.content, options)
    }
    if (args.mode !== undefined) await chmod(path, args.mode)
    if (this.options.chown !== undefined && process.getuid?.() === 0) {
      await chown(path, this.options.chown.uid, this.options.chown.gid)
    }
  }

  async removeFile(args: { path: string }): Promise<void> {
    await rm(await this.target(args.path, 'write'), { force: true })
  }

  async mkdir(args: { path: string }): Promise<void> {
    await mkdir(await this.target(args.path, 'write'), { recursive: true })
  }

  async rename(args: { from: string; to: string }): Promise<void> {
    await rename(await this.target(args.from, 'write'), await this.target(args.to, 'write'))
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
