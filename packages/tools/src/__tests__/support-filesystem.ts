import {
  chmod as nodeChmod,
  mkdir as nodeMkdir,
  readdir as nodeReaddir,
  readFile as nodeReadFile,
  readlink as nodeReadlink,
  rename as nodeRename,
  stat as nodeStat,
  unlink as nodeUnlink,
  writeFile as nodeWriteFile,
} from 'node:fs/promises'

import {
  AgentFileSystemPort,
  FileSystemPort,
  type FileStat,
  type FileSystemEntry,
  type ThreadId,
} from '@dltech/atlas-core'

import { walkGlob } from './walk-glob'

export class LocalFileSystemPort extends AgentFileSystemPort implements FileSystemPort {
  stat(args: { path: string }): Promise<FileStat> {
    return nodeStat(args.path)
  }

  async readLink(args: { path: string }): Promise<string | null> {
    return await nodeReadlink(args.path).catch(() => null)
  }

  readFile(args: { path: string }): Promise<string> {
    return nodeReadFile(args.path, 'utf8')
  }

  async readBytes(args: { path: string }): Promise<Uint8Array> {
    return await nodeReadFile(args.path)
  }

  async writeFile(args: {
    path: string
    content: string | Uint8Array
    mode?: number
  }): Promise<void> {
    await nodeWriteFile(args.path, args.content, {
      ...(typeof args.content === 'string' ? { encoding: 'utf8' as const } : {}),
      ...(args.mode === undefined ? {} : { mode: args.mode }),
    })
    if (args.mode !== undefined) await nodeChmod(args.path, args.mode)
  }

  async removeFile(args: { path: string }): Promise<void> {
    await nodeUnlink(args.path)
  }

  async mkdir(args: { path: string }): Promise<void> {
    await nodeMkdir(args.path, { recursive: true })
  }

  async rename(args: { from: string; to: string }): Promise<void> {
    await nodeRename(args.from, args.to)
  }

  readDirectory(args: { path: string }): Promise<readonly FileSystemEntry[]> {
    return nodeReaddir(args.path, { withFileTypes: true })
  }

  async glob(args: {
    pattern: string
    cwd: string
    dot?: boolean
    signal?: AbortSignal
  }): Promise<readonly string[]> {
    return await walkGlob({
      pattern: args.pattern,
      cwd: args.cwd,
      dot: args.dot ?? false,
      ...(args.signal === undefined ? {} : { signal: args.signal }),
    })
  }
}

export type FileSystemCall = { readonly name: string; readonly path: string }

export class RecordingFileSystemPort extends AgentFileSystemPort {
  readonly calls: FileSystemCall[] = []
  readonly waves: FileSystemCall[][] = []
  private inFlight = 0

  constructor(private readonly inner: FileSystemPort = new LocalFileSystemPort()) {
    super()
  }

  names(): string[] {
    return this.calls.map((call) => call.name)
  }

  async stat(args: { path: string; threadId?: ThreadId | undefined }): Promise<FileStat> {
    return await this.record({
      name: 'stat',
      path: args.path,
      run: () => this.inner.stat({ path: args.path }),
    })
  }

  async readLink(args: { path: string; threadId?: ThreadId | undefined }): Promise<string | null> {
    return await this.record({
      name: 'readLink',
      path: args.path,
      run: () => this.inner.readLink({ path: args.path }),
    })
  }

  async readFile(args: { path: string; threadId?: ThreadId | undefined }): Promise<string> {
    return await this.record({
      name: 'readFile',
      path: args.path,
      run: () => this.inner.readFile({ path: args.path }),
    })
  }

  async readBytes(args: { path: string; threadId?: ThreadId | undefined }): Promise<Uint8Array> {
    return await this.record({
      name: 'readBytes',
      path: args.path,
      run: () => this.inner.readBytes({ path: args.path }),
    })
  }

  async writeFile(args: {
    path: string
    content: string | Uint8Array
    mode?: number | undefined
    threadId?: ThreadId | undefined
  }): Promise<void> {
    await this.record({
      name: 'writeFile',
      path: args.path,
      run: () =>
        this.inner.writeFile({
          path: args.path,
          content: args.content,
          ...(args.mode === undefined ? {} : { mode: args.mode }),
        }),
    })
  }

  async removeFile(args: { path: string; threadId?: ThreadId | undefined }): Promise<void> {
    await this.record({
      name: 'removeFile',
      path: args.path,
      run: () => this.inner.removeFile({ path: args.path }),
    })
  }

  async mkdir(args: { path: string; threadId?: ThreadId | undefined }): Promise<void> {
    await this.record({
      name: 'mkdir',
      path: args.path,
      run: () => this.inner.mkdir({ path: args.path }),
    })
  }

  async rename(args: { from: string; to: string; threadId?: ThreadId | undefined }): Promise<void> {
    await this.record({
      name: 'rename',
      path: args.from,
      run: () => this.inner.rename({ from: args.from, to: args.to }),
    })
  }

  async readDirectory(args: {
    path: string
    threadId?: ThreadId | undefined
  }): Promise<readonly FileSystemEntry[]> {
    return await this.record({
      name: 'readDirectory',
      path: args.path,
      run: () => this.inner.readDirectory({ path: args.path }),
    })
  }

  async glob(args: {
    pattern: string
    cwd: string
    dot?: boolean | undefined
    signal?: AbortSignal | undefined
    threadId?: ThreadId | undefined
  }): Promise<readonly string[]> {
    return await this.record({
      name: 'glob',
      path: args.cwd,
      run: () =>
        this.inner.glob({
          pattern: args.pattern,
          cwd: args.cwd,
          ...(args.dot === undefined ? {} : { dot: args.dot }),
          ...(args.signal === undefined ? {} : { signal: args.signal }),
        }),
    })
  }

  private async record<T>(args: { name: string; path: string; run: () => Promise<T> }): Promise<T> {
    if (this.inFlight === 0) this.waves.push([])
    const call = { name: args.name, path: args.path }
    this.calls.push(call)
    this.waves.at(-1)?.push(call)
    this.inFlight += 1

    try {
      return await args.run()
    } finally {
      this.inFlight -= 1
    }
  }
}
