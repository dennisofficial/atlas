import { describe, expect, it } from 'bun:test'

import {
  CallInterruptedError,
  toThreadId,
  type ProcessHandle,
  type ProcessPort,
  type SpawnCommand,
} from '@dltech/atlas-core'

import { GrepTool } from '../grep'
import { GREP_OUTPUT_LIMIT_BYTES, grepBudgetOf } from '../grep-budget'
import { runPosixGrep } from '../grep-fallback'
import { LocalFileSystemPort } from './support-filesystem'

const bytes = (text: string) => new TextEncoder().encode(text)
const stream = (chunks: Uint8Array[]) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk)
      controller.close()
    },
  })

class SearchProcesses implements ProcessPort {
  readonly spawned: SpawnCommand[] = []
  terminated = false

  constructor(
    private readonly reply: {
      stdout: Uint8Array[]
      stderr?: string
      exitCode?: number
      onSpawn?: () => void
    },
  ) {}

  which() {
    return 'rg'
  }

  spawn(args: SpawnCommand): ProcessHandle {
    this.spawned.push(args)
    this.reply.onSpawn?.()
    return {
      stdout: stream(this.reply.stdout),
      stderr: stream([bytes(this.reply.stderr ?? '')]),
      exited: Promise.resolve(this.reply.exitCode ?? 0),
      terminate: () => {
        this.terminated = true
      },
    }
  }
}

const search = (args: { processes: SearchProcesses; signal?: AbortSignal; offset?: number }) =>
  new GrepTool(args.processes, new LocalFileSystemPort()).invoke({
    input: { pattern: 'needle', offset: args.offset ?? 0, headLimit: 2 },
    signal: args.signal ?? new AbortController().signal,
    idempotencyKey: 'grep-budget',
    projectDirectory: '/work',
    threadId: toThreadId('thread-1'),
  })

class ManyFiles extends LocalFileSystemPort {
  override async glob() {
    return Array.from({ length: 300 }, (_, index) => `/work/${index}.ts`)
  }
}

const fallback = (args: { processes: SearchProcesses; budget: ReturnType<typeof grepBudgetOf> }) =>
  runPosixGrep({
    ...args,
    pattern: 'needle',
    searchPath: '/work',
    cwd: '/work',
    include: undefined,
    excludeSegments: [],
    caseInsensitive: false,
    context: undefined,
    signal: new AbortController().signal,
    files: new ManyFiles(),
    threadId: toThreadId('thread-1'),
  })

describe('grep budgets', () => {
  it('passes a two minute deadline and one sentinel byte to the spawn', async () => {
    const processes = new SearchProcesses({ stdout: [] })
    await search({ processes })
    const command = processes.spawned[0]
    expect(command?.timeoutMs).toBeGreaterThan(119_000)
    expect(command?.timeoutMs).toBeLessThanOrEqual(120_000)
    expect(command?.outputLimitBytes).toBe(GREP_OUTPUT_LIMIT_BYTES + 1)
  })

  it('returns complete lines without inventing a total on timeout', async () => {
    const processes = new SearchProcesses({ stdout: [bytes('one\ntwo\nthree')], exitCode: 124 })
    const result = await search({ processes })
    if (!result.ok) throw new Error(result.reason)
    expect(result.output).toMatchObject({ matches: ['one', 'two'], truncated: true })
    expect(result.modelText).toContain('Showing matches 1-2.')
    expect(result.modelText).toContain('120-second')
  })

  it('asks for a narrower search when the requested page did not arrive', async () => {
    const processes = new SearchProcesses({ stdout: [bytes('one\n')], exitCode: 124 })
    expect(await search({ processes, offset: 1 })).toMatchObject({
      ok: false,
      reason: expect.stringContaining('Narrow the pattern'),
    })
  })

  it('drops the cut line at the byte cap and keeps a bounded page', async () => {
    const processes = new SearchProcesses({
      stdout: [bytes('one\n'), new Uint8Array(GREP_OUTPUT_LIMIT_BYTES).fill(97)],
    })
    expect(await search({ processes })).toMatchObject({
      ok: true,
      output: { matches: ['one'], truncated: true },
      modelText: expect.stringContaining('8 MiB'),
    })
    expect(processes.terminated).toBe(true)
  })

  it('preserves split UTF-8, pagination and a final line without a newline', async () => {
    const text = bytes('one\né\nthree\nfour')
    const processes = new SearchProcesses({ stdout: [text.subarray(0, 5), text.subarray(5)] })
    expect(await search({ processes, offset: 1 })).toMatchObject({
      output: { matches: ['é', 'three'], truncated: true },
      modelText: expect.stringContaining('Showing matches 2-3 of 4.'),
    })
    expect(await search({ processes, offset: 3 })).toMatchObject({
      output: { matches: ['four'], truncated: false },
    })
  })

  it('shares the combined byte limit across POSIX batches', async () => {
    const processes = new SearchProcesses({ stdout: [bytes('one\n')], stderr: 'ab' })
    const result = await fallback({ processes, budget: { ...grepBudgetOf(), remainingBytes: 9 } })
    expect(processes.spawned.map((cmd) => cmd.outputLimitBytes)).toEqual([10, 4])
    expect(result.partial).toContain('8 MiB')
  })

  it('does not start another POSIX batch after the deadline', async () => {
    const budget = grepBudgetOf()
    const processes = new SearchProcesses({
      stdout: [bytes('one\n')],
      onSpawn: () => {
        budget.deadlineAt = 0
      },
    })
    const result = await fallback({ processes, budget })
    expect(processes.spawned).toHaveLength(1)
    expect(result.partial).toContain('120-second')
  })

  it('preserves a pod interruption even if the same call fills the byte budget', async () => {
    const error = new CallInterruptedError({ message: 'pod restarted' })
    class Interrupted extends SearchProcesses {
      override spawn(args: SpawnCommand): ProcessHandle {
        const handle = super.spawn(args)
        return { ...handle, exited: Promise.reject(error) }
      }
    }
    const processes = new Interrupted({ stdout: [bytes('one\ntwo\n')] })
    await expect(
      fallback({ processes, budget: { ...grepBudgetOf(), remainingBytes: 5 } }),
    ).rejects.toBe(error)
  })

  it('reports cancellation, not a partial result', async () => {
    const controller = new AbortController()
    const processes = new SearchProcesses({
      stdout: [bytes('one\n')],
      onSpawn: () => controller.abort(),
    })
    await expect(search({ processes, signal: controller.signal })).rejects.toBeInstanceOf(
      CallInterruptedError,
    )
    expect(processes.terminated).toBe(true)
  })
})

describe('grep tool description', () => {
  it('names the real default limit and that offset is a 0-based skip', () => {
    const tool = new GrepTool({} as ProcessPort, new LocalFileSystemPort())

    expect(tool.description).toContain('250')
    expect(tool.description).toContain('0-based')
    expect(tool.description).not.toContain('100 lines')
  })
})
