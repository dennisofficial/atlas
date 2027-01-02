import { readFileSync, statSync } from 'node:fs'

import { messageOf } from '@dltech/atlas-core'
import { CallFailureError, ECallFailure } from '@dltech/atlas-protocol'
import {
  killWorkloadBox,
  removeWorkloadBox,
  workloadBoxDir,
  workloadCommand,
} from '@dltech/atlas-sandbox'

import { Gate } from './gate'

const KILL_GRACE_MS = 2000
const PIPE_DRAIN_MS = 1000

export type ManagedExit = {
  exitCode: number | null
  signal: string | null
  oom: boolean
  oomKills: number
}

type OutputHandler = (bytes: Uint8Array) => void

const isDirectory = (path: string): boolean => {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

/**
 * Bun reports a missing working directory as `ENOENT … posix_spawn '<executable>'`, naming the
 * binary instead of the directory, so the directory is checked before the error is trusted.
 */
const spawnFailureOf = (args: { error: unknown; cwd: string | undefined }): CallFailureError => {
  const message =
    args.cwd !== undefined && !isDirectory(args.cwd)
      ? `the working directory ${args.cwd} does not exist`
      : messageOf(args.error)
  return new CallFailureError({ code: ECallFailure.SpawnFailed, message })
}

const signalGroup = (args: { pid: number; signal: NodeJS.Signals }): void => {
  try {
    process.kill(-args.pid, args.signal)
  } catch {
    return
  }
}

export const boxOomKillCount = (args: {
  pid: number
  boxNonce: string
  env: Record<string, string | undefined>
}): number => {
  const box = workloadBoxDir({ pid: args.pid, nonce: args.boxNonce, env: args.env })
  if (box === null) return 0
  try {
    const events = readFileSync(`${box}/memory.events`, 'utf8')
    const match = /^oom_kill\s+(\d+)$/m.exec(events)
    if (match?.[1] === undefined) return 0
    const kills = Number(match[1])
    return Number.isInteger(kills) && kills > 0 ? kills : 0
  } catch {
    return 0
  }
}

const pump = async (args: {
  stream: ReadableStream<Uint8Array>
  onOutput: OutputHandler
  readers: Set<() => void>
  gate: Gate
}): Promise<void> => {
  const reader = args.stream.getReader()
  const cancel = (): void => void reader.cancel()
  args.readers.add(cancel)
  try {
    for (;;) {
      const held = args.gate.passage()
      if (held !== undefined) await held
      const { done, value } = await reader.read()
      if (done) return
      if (value.length > 0) args.onOutput(value)
    }
  } catch {
    return
  } finally {
    args.readers.delete(cancel)
  }
}

export class ManagedProcess {
  private readonly readers = new Set<() => void>()
  private readonly gate = new Gate()
  private readonly pumps: Promise<void>
  private killing = false

  private readonly child: Bun.Subprocess<'ignore' | 'pipe', 'pipe', 'pipe'>
  private readonly env: Record<string, string | undefined>
  private readonly input: Bun.FileSink | null
  private readonly boxNonce: string
  private readonly oomBaseline: number

  private constructor(args: {
    child: Bun.Subprocess<'ignore' | 'pipe', 'pipe', 'pipe'>
    input: Bun.FileSink | null
    env: Record<string, string | undefined>
    boxNonce: string
    onStdout: OutputHandler
    onStderr: OutputHandler
  }) {
    this.child = args.child
    this.input = args.input
    this.env = args.env
    this.boxNonce = args.boxNonce
    this.oomBaseline = boxOomKillCount({
      pid: args.child.pid,
      boxNonce: args.boxNonce,
      env: args.env,
    })
    const readers = this.readers
    const gate = this.gate
    this.pumps = Promise.all([
      pump({ stream: args.child.stdout, onOutput: args.onStdout, readers, gate }),
      pump({ stream: args.child.stderr, onOutput: args.onStderr, readers, gate }),
    ]).then(() => undefined)
  }

  static spawn(args: {
    cmd: readonly string[]
    cwd?: string | undefined
    env: Record<string, string | undefined>
    onStdout: OutputHandler
    onStderr: OutputHandler
    input?: boolean | undefined
  }): ManagedProcess {
    try {
      const launch = workloadCommand({ cmd: args.cmd, cwd: args.cwd, env: args.env })
      const options = {
        cmd: launch.cmd,
        ...(args.cwd === undefined ? {} : { cwd: args.cwd }),
        env: args.env,
        stdout: 'pipe',
        stderr: 'pipe',
        detached: true,
      } as const
      const piped = args.input === true ? Bun.spawn({ ...options, stdin: 'pipe' }) : null
      const child = piped ?? Bun.spawn({ ...options, stdin: 'ignore' })
      return new ManagedProcess({
        child,
        input: piped?.stdin ?? null,
        env: args.env,
        boxNonce: launch.boxNonce,
        onStdout: args.onStdout,
        onStderr: args.onStderr,
      })
    } catch (error) {
      throw spawnFailureOf({ error, cwd: args.cwd })
    }
  }

  get pid(): number {
    return this.child.pid
  }

  get box(): string | null {
    return workloadBoxDir({ pid: this.child.pid, nonce: this.boxNonce })
  }

  acceptsInput(): boolean {
    return this.input !== null
  }

  writeInput(bytes: Uint8Array): boolean {
    if (this.input === null) return false
    try {
      this.input.write(bytes)
      void this.input.flush()
      return true
    } catch {
      return false
    }
  }

  closeInput(): void {
    if (this.input === null) return
    try {
      void this.input.end()
    } catch {
      return
    }
  }

  holdOutput(): void {
    if (!this.killing) this.gate.shut()
  }

  releaseOutput(): void {
    this.gate.lift()
  }

  kill(): void {
    if (this.killing) return
    this.killing = true
    this.gate.remove()
    signalGroup({ pid: this.child.pid, signal: 'SIGTERM' })
    setTimeout(() => this.killGroupNow(), KILL_GRACE_MS).unref()
  }

  killNow(): void {
    this.killing = true
    this.gate.remove()
    this.killGroupNow()
  }

  async exit(): Promise<ManagedExit> {
    await this.child.exited
    this.gate.remove()
    if (this.killing) this.killGroupNow()
    else signalGroup({ pid: this.child.pid, signal: 'SIGKILL' })
    const drained = await Promise.race([
      this.pumps.then(() => true),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), PIPE_DRAIN_MS)),
    ])
    if (!drained) for (const cancel of this.readers) cancel()
    const oomKills = Math.max(
      0,
      boxOomKillCount({ pid: this.child.pid, boxNonce: this.boxNonce, env: this.env }) -
        this.oomBaseline,
    )
    removeWorkloadBox({ pid: this.child.pid, nonce: this.boxNonce, env: this.env })
    return {
      exitCode: this.child.exitCode,
      signal: this.child.signalCode === null ? null : String(this.child.signalCode),
      oom: oomKills > 0,
      oomKills,
    }
  }

  private killGroupNow(): void {
    signalGroup({ pid: this.child.pid, signal: 'SIGKILL' })
    killWorkloadBox({ pid: this.child.pid, nonce: this.boxNonce, env: this.env })
  }
}
