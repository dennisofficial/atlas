import { ProcessPort, toThreadId, type ProcessHandle, type SpawnCommand } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { BashTool } from '../bash'
import { files, launcher, useTempAtlasHome } from './support'

useTempAtlasHome()

class RecordingPort extends ProcessPort {
  readonly spawned: SpawnCommand[] = []

  spawn(args: SpawnCommand): ProcessHandle {
    this.spawned.push(args)
    return {
      stdout: new ReadableStream({ start: (controller) => controller.close() }),
      stderr: new ReadableStream({ start: (controller) => controller.close() }),
      exited: Promise.resolve(0),
      terminate: () => undefined,
    }
  }

  which(): string {
    return 'bash'
  }
}

const foregroundOf = async (args: {
  timeoutMs?: number
  foregroundOnly?: boolean
  idempotencyKey?: string
}): Promise<SpawnCommand['foreground']> => {
  const processes = new RecordingPort()
  await new BashTool({
    launcher,
    files,
    processes,
    ...(args.foregroundOnly === undefined ? {} : { foregroundOnly: args.foregroundOnly }),
  }).invoke({
    input: {
      description: 'Run the suite',
      command: 'bun test',
      ...(args.timeoutMs === undefined ? {} : { timeoutMs: args.timeoutMs }),
    },
    signal: new AbortController().signal,
    idempotencyKey: args.idempotencyKey ?? 'bash-1',
    projectDirectory: '/tmp',
    threadId: toThreadId('thread-1'),
  })
  return processes.spawned[0]?.foreground
}

const windowOf = async (args: Parameters<typeof foregroundOf>[0]): Promise<number | undefined> =>
  (await foregroundOf(args))?.timeoutMs

describe('how long a bash call holds the turn', () => {
  it('moves to the background after a minute', async () => {
    expect(await windowOf({})).toBe(60_000)
  })

  it('holds the turn no longer when the model asks for a longer timeout', async () => {
    expect(await windowOf({ timeoutMs: 600_000 })).toBe(60_000)
  })

  it('moves to the background sooner when the model asks for less', async () => {
    expect(await windowOf({ timeoutMs: 5_000 })).toBe(5_000)
  })

  it('keeps the longer limits where no background shell exists and the timeout kills', async () => {
    expect(await windowOf({ foregroundOnly: true })).toBe(120_000)
    expect(await windowOf({ foregroundOnly: true, timeoutMs: 300_000 })).toBe(300_000)
    expect(await windowOf({ foregroundOnly: true, timeoutMs: 900_000 })).toBe(600_000)
  })

  it('names the same shell when another host replays the call, and a different one for another call', async () => {
    const first = await foregroundOf({ idempotencyKey: 'run-1:c1' })
    const replayed = await foregroundOf({ idempotencyKey: 'run-1:c1' })
    const other = await foregroundOf({ idempotencyKey: 'run-1:c2' })

    expect(first?.shellId).toMatch(/^shell-[0-9a-f]{8}$/)
    expect(replayed?.shellId).toBe(first?.shellId)
    expect(other?.shellId).not.toBe(first?.shellId)
  })

  it('tells the model that timeoutMs cannot lengthen the wait', () => {
    const { description } = new BashTool({ launcher, files, processes: new RecordingPort() })

    expect(description).toContain('A call waits at most 60000 ms')
    expect(description).toContain('timeoutMs can shorten that wait, never lengthen it')
  })
})
