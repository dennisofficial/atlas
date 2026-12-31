import { describe, expect, it } from 'bun:test'

import {
  CallInterruptedError,
  toThreadId,
  type FileSystemPort,
  type ProcessHandle,
  type ProcessPort,
  type SpawnCommand,
} from '@dltech/atlas-core'

import { grepBudgetOf } from '../grep-budget'
import { runPosixGrep, type SearchResult } from '../grep-fallback'
import { RecordingFileSystemPort } from './support-filesystem'

const streamOf = (text: string): ReadableStream<Uint8Array> =>
  new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(text))
      controller.close()
    },
  })

class FakeProcesses implements ProcessPort {
  readonly spawned: SpawnCommand[] = []
  readonly terminated: SpawnCommand[] = []

  constructor(private readonly onSpawn?: (handle: { terminate: () => void }) => void) {}

  which(): string | null {
    return null
  }

  spawn(args: SpawnCommand): ProcessHandle {
    this.spawned.push(args)
    const handle: ProcessHandle = {
      stdout: streamOf(''),
      stderr: streamOf(''),
      exited: Promise.resolve(0),
      terminate: () => {
        this.terminated.push(args)
      },
    }
    this.onSpawn?.(handle)
    return handle
  }
}

const fakeFiles = (entries: readonly string[], stat?: FileSystemPort['stat']): FileSystemPort => ({
  stat:
    stat ??
    (async () => {
      throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' })
    }),
  readLink: async () => null,
  readFile: async () => {
    throw new Error('ENOENT')
  },
  readBytes: async () => {
    throw new Error('ENOENT')
  },
  writeFile: async () => undefined,
  removeFile: async () => undefined,
  mkdir: async () => undefined,
  rename: async () => undefined,
  readDirectory: async () => [],
  glob: async () => entries,
})

const searchWith = (args: {
  processes: FakeProcesses
  files: FileSystemPort
  signal: AbortSignal
}): Promise<SearchResult> =>
  runPosixGrep({
    pattern: 'needle',
    searchPath: '/work',
    cwd: '/work',
    include: undefined,
    excludeSegments: [],
    caseInsensitive: false,
    context: undefined,
    signal: args.signal,
    processes: args.processes,
    files: new RecordingFileSystemPort(args.files),
    threadId: toThreadId('thread-1'),
    budget: grepBudgetOf(),
  })

describe('runPosixGrep under an abort signal', () => {
  it('spawns no grep at all when the signal is already aborted', async () => {
    const controller = new AbortController()
    controller.abort()
    const processes = new FakeProcesses()

    const search = searchWith({
      processes,
      files: fakeFiles(['/work/a.ts']),
      signal: controller.signal,
    })

    await expect(search).rejects.toBeInstanceOf(CallInterruptedError)
    expect(processes.spawned).toHaveLength(0)
  })

  it('spawns no grep over a single file when the signal is already aborted', async () => {
    const controller = new AbortController()
    controller.abort()
    const processes = new FakeProcesses()
    const files = fakeFiles([], async () => ({
      size: 1,
      mode: 0o100644,
      mtimeMs: 0,
      isFile: () => true,
      isDirectory: () => false,
    }))

    const search = searchWith({ processes, files, signal: controller.signal })

    await expect(search).rejects.toBeInstanceOf(CallInterruptedError)
    expect(processes.spawned).toHaveLength(0)
  })

  it('stops spawning further batches once the signal aborts mid-search', async () => {
    const controller = new AbortController()
    const processes = new FakeProcesses(() => controller.abort())
    const entries = Array.from({ length: 130 }, (_, index) => `/work/file-${index}.ts`)

    const search = searchWith({ processes, files: fakeFiles(entries), signal: controller.signal })

    await expect(search).rejects.toBeInstanceOf(CallInterruptedError)
    expect(processes.spawned).toHaveLength(1)
    expect(processes.terminated).toHaveLength(1)
  })
})
