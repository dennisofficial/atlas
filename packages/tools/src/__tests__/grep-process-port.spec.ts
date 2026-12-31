import { describe, expect, it } from 'bun:test'

import {
  EProcessOutcome,
  toThreadId,
  type FileSystemPort,
  type ProcessHandle,
  type ProcessPort,
  type SpawnCommand,
  type ThreadId,
  type ToolOutcome,
} from '@dltech/atlas-core'

import { ECallFailure } from '@dltech/atlas-protocol'

import { GrepTool } from '../grep'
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
  readonly probed: { command: string; threadId?: ThreadId | undefined }[] = []

  constructor(
    private readonly ripgrep: string | null,
    private readonly stdout = '',
    private readonly exitCode = 1,
  ) {}

  which(args: { command: string; threadId?: ThreadId | undefined }): string | null {
    this.probed.push(args)
    return args.command === 'rg' ? this.ripgrep : null
  }

  spawn(args: SpawnCommand): ProcessHandle {
    this.spawned.push(args)
    return {
      stdout: streamOf(this.stdout),
      stderr: streamOf(''),
      exited: Promise.resolve(this.exitCode),
      terminate: () => undefined,
    }
  }
}

class VendoredProcesses extends FakeProcesses {
  readonly vendoredProbes: { command: string; threadId?: ThreadId | undefined }[] = []

  constructor(
    ripgrep: string | null,
    private readonly vendoredAnswer: string | null,
    stdout = '',
    exitCode = 1,
  ) {
    super(ripgrep, stdout, exitCode)
  }

  async vendored(args: {
    command: string
    threadId?: ThreadId | undefined
  }): Promise<string | null> {
    this.vendoredProbes.push(args)
    return this.vendoredAnswer
  }
}

const fakeFiles = (entries: readonly string[]): FileSystemPort => ({
  stat: async () => {
    throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' })
  },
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

const searchWith = (processes: FakeProcesses, files?: FileSystemPort): Promise<ToolOutcome> =>
  new GrepTool(processes, new RecordingFileSystemPort(files ?? fakeFiles([]))).invoke({
    input: { pattern: 'needle' },
    signal: new AbortController().signal,
    idempotencyKey: 'grep-process-port',
    projectDirectory: '/work',
    threadId: toThreadId('thread-1'),
  })

describe('GrepTool over a ProcessPort', () => {
  it('asks the port whether ripgrep exists and spawns the binary it names', async () => {
    const processes = new FakeProcesses('/container/bin/rg')

    const outcome = await searchWith(processes)

    expect(outcome.ok).toBe(true)
    expect(processes.spawned[0]?.cmd[0]).toBe('/container/bin/rg')
  })

  it('spawns ripgrep with the search flags in a fixed order', async () => {
    const processes = new FakeProcesses('/container/bin/rg')

    await new GrepTool(processes, new RecordingFileSystemPort(fakeFiles([]))).invoke({
      input: { pattern: 'needle', glob: '*.ts', caseInsensitive: true, context: 2 },
      signal: new AbortController().signal,
      idempotencyKey: 'grep-process-port-flags',
      projectDirectory: '/work',
      threadId: toThreadId('thread-1'),
    })

    expect(processes.spawned[0]?.cmd).toEqual([
      '/container/bin/rg',
      '--with-filename',
      '--hidden',
      '--follow',
      '--glob',
      '!.git',
      '--glob',
      '!.svn',
      '--glob',
      '!.hg',
      '--glob',
      '!.jj',
      '--glob',
      '!.sl',
      '--max-columns',
      '500',
      '--line-number',
      '--ignore-case',
      '--context',
      '2',
      '--glob',
      '*.ts',
      '--regexp',
      'needle',
      '/work',
    ])
  })

  it('falls back to POSIX grep when the port has no ripgrep', async () => {
    const processes = new FakeProcesses(null, '', 0)

    const outcome = await searchWith(processes, fakeFiles(['/work/a.ts']))

    expect(outcome.ok).toBe(true)
    expect(processes.spawned[0]?.cmd[0]).toBe('grep')
    expect(processes.spawned[0]?.cmd).toContain('/work/a.ts')
  })

  it('spawns no grep at all when the fallback finds nothing to search', async () => {
    const processes = new FakeProcesses(null)

    const outcome = await searchWith(processes, fakeFiles([]))

    expect(outcome.ok).toBe(true)
    expect(processes.spawned).toHaveLength(0)
  })

  it('searches in batches rather than past the argument limit', async () => {
    const processes = new FakeProcesses(null, '', 0)
    const entries = Array.from({ length: 130 }, (_, index) => `/work/file-${index}.ts`)

    const outcome = await searchWith(processes, fakeFiles(entries))

    expect(outcome.ok).toBe(true)
    expect(processes.spawned).toHaveLength(2)
    expect(processes.spawned[0]?.cmd.filter((part) => part.startsWith('/work/'))).toHaveLength(128)
  })

  it('reads the matches the spawned search printed', async () => {
    const processes = new FakeProcesses('/container/bin/rg', '/work/a.ts:2:const needle = 1\n', 0)

    const outcome = await searchWith(processes)

    expect(outcome.ok).toBe(true)
    if (!outcome.ok) throw new Error('unreachable')
    expect(outcome.output).toMatchObject({
      matches: ['/work/a.ts:2:const needle = 1'],
      paths: ['/work/a.ts'],
    })
  })

  it('prefers the vendored binary over a system ripgrep, probing with the calling thread', async () => {
    const processes = new VendoredProcesses('/usr/bin/rg', '/vendored/rg')

    const outcome = await searchWith(processes)

    expect(outcome.ok).toBe(true)
    expect(processes.spawned[0]?.cmd[0]).toBe('/vendored/rg')
    expect(processes.vendoredProbes[0]?.threadId).toBe(toThreadId('thread-1'))
    expect(processes.probed).toHaveLength(0)
  })

  it('uses the system ripgrep when the port has nothing vendored', async () => {
    const processes = new VendoredProcesses('/usr/bin/rg', null)

    const outcome = await searchWith(processes)

    expect(outcome.ok).toBe(true)
    expect(processes.spawned[0]?.cmd[0]).toBe('/usr/bin/rg')
  })

  it('carries the calling thread onto the probe and the spawn, so a router can place both', async () => {
    const processes = new FakeProcesses('/container/bin/rg')

    const outcome = await searchWith(processes)

    expect(outcome.ok).toBe(true)
    expect(processes.spawned[0]?.threadId).toBe(toThreadId('thread-1'))
    expect(processes.probed[0]?.threadId).toBe(toThreadId('thread-1'))
  })

  it('falls back to POSIX grep when the named ripgrep cannot be spawned', async () => {
    const processes = new MissingRipgrepProcesses()

    const outcome = await searchWith(processes, fakeFiles(['/work/a.ts']))

    expect(outcome.ok).toBe(true)
    expect(processes.spawned.map((command) => command.cmd[0])).toEqual(['rg', 'grep'])
  })

  it('folds the stderr of a failed search onto one trimmed line', async () => {
    const processes = new ComplainingProcesses('\n  regex parse error:\n\t  unclosed group \n')

    const outcome = await searchWith(processes)

    expect(outcome).toMatchObject({
      ok: false,
      reason: 'ripgrep exited 2: regex parse error: unclosed group',
    })
  })
})

class ComplainingProcesses extends FakeProcesses {
  constructor(private readonly complaint: string) {
    super('/container/bin/rg', '', 2)
  }

  override spawn(args: SpawnCommand): ProcessHandle {
    return { ...super.spawn(args), stderr: streamOf(this.complaint) }
  }
}

class MissingRipgrepProcesses extends FakeProcesses {
  constructor() {
    super('rg')
  }

  override spawn(args: SpawnCommand): ProcessHandle {
    if (args.cmd[0] !== 'rg') return super.spawn(args)
    this.spawned.push(args)
    const failure = new Error('Executable not found in $PATH: "rg"')
    return {
      stdout: streamOf(''),
      stderr: streamOf(''),
      exited: Promise.reject(failure),
      outcome: Promise.resolve({
        kind: EProcessOutcome.Failed,
        code: ECallFailure.SpawnFailed,
        message: failure.message,
      }),
      terminate: () => undefined,
    }
  }
}
