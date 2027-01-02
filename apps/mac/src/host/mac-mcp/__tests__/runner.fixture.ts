import type { JsonRpcMessage, MacClientFrame } from '@dltech/atlas-protocol/mac-link'

import { createMacMcpRunner, type MacMcpRunnerArgs } from '../runner'

export const waitFor = async (predicate: () => boolean): Promise<void> => {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (predicate()) return
    await Bun.sleep(5)
  }
  throw new Error('timed out waiting for a frame')
}

const createFakeChild = () => {
  const writes: string[] = []
  const kills: string[] = []
  let settle: (code: number) => void = () => undefined
  const exited = new Promise<number>((resolve) => {
    settle = resolve
  })
  let out: ReadableStreamDefaultController<Uint8Array> | undefined
  let err: ReadableStreamDefaultController<Uint8Array> | undefined
  const stdout = new ReadableStream<Uint8Array>({
    start: (controller) => {
      out = controller
    },
  })
  const stderr = new ReadableStream<Uint8Array>({
    start: (controller) => {
      err = controller
    },
  })
  let ended = false
  const encoder = new TextEncoder()
  const end = (code: number, signal?: string): void => {
    if (signal !== undefined) kills.push(signal)
    if (ended) return
    ended = true
    settle(code)
    out?.close()
    err?.close()
  }
  return {
    child: {
      stdin: {
        write: (chunk: string) => {
          writes.push(chunk)
        },
        flush: async () => undefined,
      },
      stdout,
      stderr,
      exited,
      kill: (signal: string) => end(0, signal),
    },
    writes: () => writes,
    kills: () => kills,
    emit: (message: JsonRpcMessage) => out?.enqueue(encoder.encode(`${JSON.stringify(message)}\n`)),
    die: (code: number) => end(code),
  }
}

const fakeTimers = () => {
  const ticks: (() => void)[] = []
  let active = true
  const setIntervalFn = ((handler: () => void) => {
    ticks.push(handler)
    active = true
    return ticks.length as unknown as ReturnType<typeof setInterval>
  }) as unknown as typeof setInterval
  const clearIntervalFn = (() => {
    active = false
  }) as unknown as typeof clearInterval
  return {
    timers: { setInterval: setIntervalFn, clearInterval: clearIntervalFn },
    tick: () => {
      for (const handler of ticks) handler()
    },
    active: () => active,
  }
}

export const stdio = (env?: Record<string, string>) => ({
  name: 'paper',
  transport: {
    kind: 'stdio' as const,
    command: 'paper',
    args: ['mcp'],
    ...(env === undefined ? {} : { env }),
  },
})

export const remote = () => ({
  name: 'remote',
  transport: { kind: 'http' as const, url: 'http://127.0.0.1:9/mcp' },
})

export const harness = (overrides: Partial<MacMcpRunnerArgs> = {}) => {
  const frames: MacClientFrame[] = []
  const spawns: {
    cmd: string[] | undefined
    env: Record<string, string | undefined> | undefined
    child: ReturnType<typeof createFakeChild>
  }[] = []
  const spawn = ((options: { cmd?: string[]; env?: Record<string, string | undefined> }) => {
    const child = createFakeChild()
    spawns.push({ cmd: options.cmd, env: options.env, child })
    return child.child
  }) as unknown as typeof Bun.spawn
  const timers = fakeTimers()
  let clock = 0
  const runner = createMacMcpRunner({
    emit: (frame) => {
      frames.push(frame)
    },
    spawn,
    path: async () => '/opt/homebrew/bin:/usr/bin',
    now: () => clock,
    timers: timers.timers,
    ...overrides,
  })
  return {
    runner,
    frames,
    spawns,
    timers,
    advance: (ms: number) => {
      clock += ms
    },
  }
}

export const closedFrames = (frames: readonly MacClientFrame[]) =>
  frames.filter((frame) => frame.type === 'closed')
