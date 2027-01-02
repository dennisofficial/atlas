import { messageOf } from '@dltech/atlas-core'

import { ManagedProcess, type ManagedExit } from '../process/managed'
import { captureOf, type Capture } from './capture'
import {
  ECaptureKind,
  EKeeperMessage,
  EKeeperRequest,
  EOutputStream,
  type KeeperCapture,
  type KeeperMessage,
  type KeeperProcessState,
  type KeeperReply,
  type KeeperRequest,
} from './protocol'
import { StreamFlow } from './flow'
import type { RunningWork } from './roster'

type Entry = {
  id: string
  pid: number
  input: boolean
  process: ManagedProcess | null
  capture: Capture
  flow: StreamFlow | null
  meta: unknown
  inputClosed: boolean
  exit: ManagedExit | null
  grew: boolean
  closed: Promise<void>
}

type SpawnRequest = Extract<KeeperRequest, { type: EKeeperRequest.Spawn }>
type TableRequest = Exclude<KeeperRequest, { type: EKeeperRequest.Shutdown }>

const LOST_EXIT: ManagedExit = { exitCode: null, signal: null, oom: false, oomKills: 0 }

const replyTo = (req: number, extra: Partial<KeeperReply> = {}): KeeperReply => ({
  ...extra,
  type: EKeeperMessage.Reply,
  req,
})

const flowOf = (capture: KeeperCapture): StreamFlow | null =>
  capture.kind === ECaptureKind.Stream ? new StreamFlow(capture) : null

export class ProcessTable {
  private readonly entries = new Map<string, Entry>()
  private epoch = 0

  constructor(
    private readonly args: {
      emit: (message: KeeperMessage) => void
      changed?: (() => void) | undefined
    },
  ) {}

  handle(request: TableRequest): KeeperReply | null {
    switch (request.type) {
      case EKeeperRequest.Spawn:
        return this.spawn(request)
      case EKeeperRequest.Redirect:
        return this.redirect(request)
      case EKeeperRequest.Claim:
        return replyTo(request.req, { processes: this.states(), epoch: this.epoch })
      case EKeeperRequest.KeepEpoch:
        this.epoch = Math.max(this.epoch, request.epoch)
        return replyTo(request.req)
      case EKeeperRequest.Sync:
        return replyTo(request.req)
      case EKeeperRequest.Kill:
        this.kill(request)
        return null
      case EKeeperRequest.Write:
        this.entries.get(request.id)?.process?.writeInput(Buffer.from(request.data, 'base64'))
        return null
      case EKeeperRequest.CloseInput:
        this.closeInput(request.id)
        return null
      case EKeeperRequest.Ack:
        this.ack(request)
        return null
      case EKeeperRequest.SetMeta:
        this.setMeta(request)
        return null
      case EKeeperRequest.Release:
        this.release(request.id)
        return null
    }
  }

  runningWork(): RunningWork[] {
    return [...this.entries.values()].flatMap(({ process }) =>
      process === null ? [] : [{ pid: process.pid, box: process.box }],
    )
  }

  async stop(): Promise<void> {
    const running = [...this.entries.values()].filter((entry) => entry.process !== null)
    for (const entry of running) entry.process?.kill()
    await Promise.all(running.map((entry) => entry.closed))
  }

  private spawn(request: SpawnRequest): KeeperReply {
    if (this.entries.has(request.id)) {
      return replyTo(request.req, { error: `a process ${request.id} already exists` })
    }
    try {
      const entry = this.start(request)
      this.entries.set(request.id, entry)
      this.args.changed?.()
      return replyTo(request.req, { pid: entry.pid })
    } catch (error) {
      return replyTo(request.req, { error: messageOf(error) })
    }
  }

  private start(request: SpawnRequest): Entry {
    const holder: { entry: Entry | null } = { entry: null }
    const capture = this.captureFor({ holder, spec: request.capture })
    const output = (stream: EOutputStream) => (bytes: Uint8Array) => {
      if (holder.entry !== null) this.output({ entry: holder.entry, stream, bytes })
    }
    let process: ManagedProcess
    try {
      process = ManagedProcess.spawn({
        cmd: request.cmd,
        cwd: request.cwd,
        env: request.env,
        input: request.input,
        onStdout: output(EOutputStream.Stdout),
        onStderr: output(EOutputStream.Stderr),
      })
    } catch (error) {
      capture.finish()
      throw error
    }
    const entry: Entry = {
      id: request.id,
      pid: process.pid,
      input: process.acceptsInput(),
      process,
      capture,
      flow: flowOf(request.capture),
      meta: request.meta,
      inputClosed: false,
      exit: null,
      grew: false,
      closed: Promise.resolve(),
    }
    holder.entry = entry
    entry.closed = process
      .exit()
      .catch(() => LOST_EXIT)
      .then((exit) => this.ended({ entry, exit }))
    return entry
  }

  private captureFor(args: { holder: { entry: Entry | null }; spec: KeeperCapture }): Capture {
    return captureOf({ spec: args.spec, handleFull: () => args.holder.entry?.process?.kill() })
  }

  private output(args: { entry: Entry; stream: EOutputStream; bytes: Uint8Array }): void {
    const { entry, stream, bytes } = args
    if (!this.holds(entry)) return
    entry.capture.write({ stream, bytes })
    if (entry.flow !== null) {
      this.stream({ entry, flow: entry.flow, stream, bytes })
      return
    }
    if (entry.grew) return
    entry.grew = true
    setImmediate(() => this.reportGrowth(entry))
  }

  private stream(args: {
    entry: Entry
    flow: StreamFlow
    stream: EOutputStream
    bytes: Uint8Array
  }): void {
    const { entry, flow, stream, bytes } = args
    const end = entry.capture.counters().total
    const { send, hold } = flow.offer(end)
    if (hold) entry.process?.holdOutput()
    if (!send) return
    const data = Buffer.from(bytes).toString('base64')
    this.args.emit({ type: EKeeperMessage.Data, id: entry.id, stream, data, end })
  }

  private ack(request: { id: string; bytes: number }): void {
    const entry = this.entries.get(request.id)
    if (entry === undefined || entry.flow === null) return
    const { total } = entry.capture.counters()
    if (entry.flow.ack({ bytes: request.bytes, total }).release) entry.process?.releaseOutput()
  }

  private reportGrowth(entry: Entry): void {
    if (!entry.grew || !this.holds(entry)) return
    entry.grew = false
    this.args.emit({ type: EKeeperMessage.Grew, id: entry.id, ...entry.capture.counters() })
  }

  private ended(args: { entry: Entry; exit: ManagedExit }): void {
    const { entry, exit } = args
    entry.capture.finish()
    if (entry.flow === null) entry.grew = true
    this.reportGrowth(entry)
    entry.exit = exit
    entry.process = null
    if (this.holds(entry)) {
      this.args.emit({ type: EKeeperMessage.Exit, id: entry.id, exit })
    }
    this.args.changed?.()
  }

  private redirect(
    request: Extract<KeeperRequest, { type: EKeeperRequest.Redirect }>,
  ): KeeperReply {
    const entry = this.entries.get(request.id)
    if (entry === undefined) return replyTo(request.req, { error: `no process ${request.id}` })
    try {
      const next = this.captureFor({ holder: { entry }, spec: request.capture })
      entry.capture.finish()
      const { stored, lost } = entry.capture.counters()
      entry.capture = next
      entry.flow = flowOf(request.capture)
      entry.process?.releaseOutput()
      entry.meta = request.meta
      entry.grew = false
      if (entry.exit !== null) next.finish()
      return replyTo(request.req, { stored, lost })
    } catch (error) {
      return replyTo(request.req, { error: messageOf(error) })
    }
  }

  private kill(request: { id: string; now: boolean }): void {
    const process = this.entries.get(request.id)?.process
    if (request.now) process?.killNow()
    else process?.kill()
  }

  private closeInput(id: string): void {
    const entry = this.entries.get(id)
    if (entry === undefined) return
    entry.inputClosed = true
    entry.process?.closeInput()
  }

  private setMeta(request: { id: string; meta?: unknown }): void {
    const entry = this.entries.get(request.id)
    if (entry !== undefined) entry.meta = request.meta
  }

  private release(id: string): void {
    const entry = this.entries.get(id)
    if (entry === undefined) return
    entry.process?.killNow()
    entry.capture.finish()
    this.entries.delete(id)
  }

  private holds(entry: Entry): boolean {
    return this.entries.get(entry.id) === entry
  }

  private states(): KeeperProcessState[] {
    return [...this.entries.values()].map((entry) => {
      const stdout = entry.capture.windowOf(EOutputStream.Stdout)
      const stderr = entry.capture.windowOf(EOutputStream.Stderr)
      return {
        ...entry.capture.counters(),
        id: entry.id,
        pid: entry.pid,
        meta: entry.meta,
        input: entry.input,
        inputClosed: entry.inputClosed,
        exit: entry.exit,
        ...(stdout === undefined ? {} : { stdout }),
        ...(stderr === undefined ? {} : { stderr }),
      }
    })
  }
}
