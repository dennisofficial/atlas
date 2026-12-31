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

const windowOf = async (args: {
  timeoutMs?: number
  foregroundOnly?: boolean
}): Promise<number | undefined> => {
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
    idempotencyKey: 'bash-1',
    projectDirectory: '/tmp',
    threadId: toThreadId('thread-1'),
  })
  return processes.spawned[0]?.foreground?.timeoutMs
}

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

  it('tells the model that timeoutMs cannot lengthen the wait', () => {
    const { description } = new BashTool({ launcher, files, processes: new RecordingPort() })

    expect(description).toContain('A call waits at most 60000 ms')
    expect(description).toContain('timeoutMs can shorten that wait, never lengthen it')
  })
})
