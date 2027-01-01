import {
  EFileContent,
  FileSystemPort,
  type FileStat,
  type FileSystemEntry,
  type LineRange,
  type LineRead,
} from '@dltech/atlas-core'

import type { RemoteCalls } from '../remote-calls'
import { invoke } from './results'

export type DaemonFileSystemArgs = { calls: RemoteCalls }

const statOf = (value: {
  size: number
  mode: number
  mtimeMs: number
  isFile: boolean
  isDirectory: boolean
}): FileStat => ({
  size: value.size,
  mode: value.mode,
  mtimeMs: value.mtimeMs,
  isFile: () => value.isFile,
  isDirectory: () => value.isDirectory,
})

const entryOf = (value: {
  name: string
  isFile: boolean
  isDirectory: boolean
}): FileSystemEntry => ({
  name: value.name,
  isFile: () => value.isFile,
  isDirectory: () => value.isDirectory,
})

export class DaemonFileSystemPort extends FileSystemPort {
  constructor(protected readonly args: DaemonFileSystemArgs) {
    super()
  }

  async stat(args: { path: string }): Promise<FileStat> {
    return statOf(await invoke({ calls: this.args.calls, op: { op: 'stat', path: args.path } }))
  }

  async readLink(args: { path: string }): Promise<string | null> {
    return await invoke({ calls: this.args.calls, op: { op: 'readLink', path: args.path } }).catch(
      (error: unknown) => {
        if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null
        throw error
      },
    )
  }

  async readFile(args: { path: string }): Promise<string> {
    return await invoke({ calls: this.args.calls, op: { op: 'readFile', path: args.path } })
  }

  async readBytes(args: { path: string }): Promise<Uint8Array> {
    const base64 = await invoke({
      calls: this.args.calls,
      op: { op: 'readBytes', path: args.path },
    })
    return new Uint8Array(Buffer.from(base64, 'base64'))
  }

  async readLines(args: LineRange & { path: string }): Promise<LineRead> {
    const { path, firstLine, limit } = args
    const { stat, content } = await invoke({
      calls: this.args.calls,
      op: { op: 'readLines', path, firstLine, limit },
    })
    return {
      stats: statOf(stat),
      content:
        content.kind === EFileContent.NotText
          ? { kind: content.kind, head: new Uint8Array(Buffer.from(content.head, 'base64')) }
          : content,
    }
  }

  async writeFile(args: {
    path: string
    content: string | Uint8Array
    mode?: number
    atomic?: boolean
  }): Promise<void> {
    await invoke({
      calls: this.args.calls,
      op: {
        op: 'writeFile',
        path: args.path,
        ...(typeof args.content === 'string'
          ? { content: args.content }
          : { content: Buffer.from(args.content).toString('base64'), encoding: 'base64' as const }),
        ...(args.mode === undefined ? {} : { mode: args.mode }),
        ...(args.atomic === true ? { atomic: true } : {}),
      },
    })
  }

  async removeFile(args: { path: string }): Promise<void> {
    await invoke({ calls: this.args.calls, op: { op: 'remove', path: args.path } })
  }

  async mkdir(args: { path: string }): Promise<void> {
    await invoke({ calls: this.args.calls, op: { op: 'mkdir', path: args.path } })
  }

  async rename(args: { from: string; to: string }): Promise<void> {
    await invoke({ calls: this.args.calls, op: { op: 'rename', from: args.from, to: args.to } })
  }

  async fetchToFile(args: {
    url: string
    path: string
    size: number
    signal?: AbortSignal
  }): Promise<void> {
    await invoke({
      calls: this.args.calls,
      op: { op: 'fetchToFile', url: args.url, path: args.path, size: args.size },
      ...(args.signal === undefined ? {} : { signal: args.signal }),
    })
  }

  async digestFile(args: {
    path: string
  }): Promise<{ sha256: string; size: number; head: Uint8Array }> {
    const value = await invoke({
      calls: this.args.calls,
      op: { op: 'digestFile', path: args.path },
    })
    return {
      sha256: value.sha256,
      size: value.size,
      head: new Uint8Array(Buffer.from(value.head, 'base64')),
    }
  }

  async putFile(args: {
    path: string
    url: string
    size: number
    signal?: AbortSignal
  }): Promise<{ sha256: string; size: number }> {
    return await invoke({
      calls: this.args.calls,
      op: { op: 'putFile', path: args.path, url: args.url, size: args.size },
      ...(args.signal === undefined ? {} : { signal: args.signal }),
    })
  }

  async readDirectory(args: { path: string }): Promise<readonly FileSystemEntry[]> {
    const entries = await invoke({
      calls: this.args.calls,
      op: { op: 'readDirectory', path: args.path },
    })
    return entries.map(entryOf)
  }

  async glob(args: {
    pattern: string
    cwd: string
    dot?: boolean
    signal?: AbortSignal
  }): Promise<readonly string[]> {
    return await invoke({
      calls: this.args.calls,
      op: {
        op: 'glob',
        pattern: args.pattern,
        cwd: args.cwd,
        ...(args.dot === undefined ? {} : { dot: args.dot }),
      },
      ...(args.signal === undefined ? {} : { signal: args.signal }),
    })
  }
}
