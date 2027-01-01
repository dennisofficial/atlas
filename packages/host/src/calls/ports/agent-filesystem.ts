import {
  AgentFileSystemPort,
  type FileRange,
  type FileStat,
  type FileSystemEntry,
  type StattedFile,
  type ThreadId,
} from '@dltech/atlas-core'
import { EDaemonCapability } from '@dltech/atlas-protocol'

import type { RemoteCalls } from '../remote-calls'
import { DaemonFileSystemPort, type DaemonFileSystemArgs } from './filesystem'

export class DaemonAgentFileSystemPort extends AgentFileSystemPort {
  private readonly files: DaemonFileSystemPort
  private readonly calls: RemoteCalls

  constructor(args: DaemonFileSystemArgs) {
    super()
    this.calls = args.calls
    this.files = new DaemonFileSystemPort(args)
  }

  stat(args: { path: string; threadId?: ThreadId | undefined }): Promise<FileStat> {
    return this.files.stat(args)
  }

  readLink(args: { path: string; threadId?: ThreadId | undefined }): Promise<string | null> {
    return this.files.readLink(args)
  }

  readFile(args: { path: string; threadId?: ThreadId | undefined }): Promise<string> {
    return this.files.readFile(args)
  }

  readBytes(args: { path: string; threadId?: ThreadId | undefined }): Promise<Uint8Array> {
    return this.files.readBytes(args)
  }

  override readRange(
    args: FileRange & { path: string; threadId?: ThreadId | undefined },
  ): Promise<Uint8Array> {
    return this.files.readRange(args)
  }

  override async readWithStat(args: {
    path: string
    length: number
    threadId?: ThreadId | undefined
  }): Promise<StattedFile> {
    if (!this.readBytesRefusesSpecialFiles()) return await super.readWithStat(args)
    const [stats, bytes] = await Promise.allSettled([
      this.stat(args),
      this.readRange({ ...args, offset: 0 }),
    ])
    if (stats.status === 'rejected') throw stats.reason
    if (!stats.value.isFile()) return { stats: stats.value, bytes: null }
    if (bytes.status === 'rejected') throw bytes.reason
    return { stats: stats.value, bytes: bytes.value }
  }

  private readBytesRefusesSpecialFiles(): boolean {
    const { calls } = this
    return (
      calls.linked() && calls.daemonCapabilities().includes(EDaemonCapability.ReadBytesRegularOnly)
    )
  }

  writeFile(args: {
    path: string
    content: string | Uint8Array
    mode?: number | undefined
    threadId?: ThreadId | undefined
  }): Promise<void> {
    return this.files.writeFile({
      path: args.path,
      content: args.content,
      ...(args.mode === undefined ? {} : { mode: args.mode }),
    })
  }

  removeFile(args: { path: string; threadId?: ThreadId | undefined }): Promise<void> {
    return this.files.removeFile(args)
  }

  mkdir(args: { path: string; threadId?: ThreadId | undefined }): Promise<void> {
    return this.files.mkdir(args)
  }

  rename(args: { from: string; to: string; threadId?: ThreadId | undefined }): Promise<void> {
    return this.files.rename(args)
  }

  readDirectory(args: {
    path: string
    threadId?: ThreadId | undefined
  }): Promise<readonly FileSystemEntry[]> {
    return this.files.readDirectory(args)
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
      cwd: args.cwd,
      ...(args.dot === undefined ? {} : { dot: args.dot }),
      ...(args.signal === undefined ? {} : { signal: args.signal }),
    })
  }
}
