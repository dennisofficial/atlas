import type { ManagedExit } from '../process/managed'
import {
  EKeeperRequest,
  EOutputStream,
  type CaptureCounters,
  type KeeperCapture,
  type KeeperProcessState,
  type KeeperReply,
  type KeeperRequest,
  type OutputWindow,
} from './protocol'

export type OutputChunk = { stream: EOutputStream; bytes: Uint8Array }

export type KeeperWire = {
  send(request: KeeperRequest): void
  confirm(
    build: (req: number) => KeeperRequest,
    apply?: (reply: KeeperReply) => void,
  ): Promise<KeeperReply>
}

const NO_WINDOW: OutputWindow = { data: '', droppedLines: 0, partialHead: false }

export class KeptProcess {
  readonly id: string
  pid = 0
  meta: unknown
  total = 0
  stored = 0
  lost = false
  diskFullAt: number | undefined
  inputClosed = false
  private input = false
  private exited: ManagedExit | null = null
  private received = 0
  private released = false
  private readonly windows: Record<EOutputStream, OutputWindow>
  private chunks: OutputChunk[] = []
  private handleData: ((chunk: OutputChunk) => void) | null = null
  private handleGrowth: (() => void) | null = null
  private settle: (exit: ManagedExit) => void = () => undefined
  private readonly ending: Promise<ManagedExit>

  constructor(
    private readonly wire: KeeperWire,
    args: { id: string; meta: unknown; input: boolean },
  ) {
    this.id = args.id
    this.meta = args.meta
    this.input = args.input
    this.windows = { [EOutputStream.Stdout]: NO_WINDOW, [EOutputStream.Stderr]: NO_WINDOW }
    this.ending = new Promise((resolve) => {
      this.settle = resolve
    })
  }

  static adopt(wire: KeeperWire, state: KeeperProcessState): KeptProcess {
    const kept = new KeptProcess(wire, state)
    kept.pid = state.pid
    kept.inputClosed = state.inputClosed
    kept.count(state)
    kept.received = state.total
    for (const stream of Object.values(EOutputStream)) {
      const window = state[stream]
      if (window === undefined) continue
      kept.windows[stream] = window
      const bytes = Buffer.from(window.data, 'base64')
      if (bytes.length > 0) kept.chunks.push({ stream, bytes })
    }
    if (state.exit !== null) kept.end(state.exit)
    return kept
  }

  get running(): boolean {
    return this.exited === null
  }

  windowOf(stream: EOutputStream): OutputWindow {
    return this.windows[stream]
  }

  onData(listener: (chunk: OutputChunk) => void): void {
    this.handleData = listener
    for (const chunk of this.chunks.splice(0)) listener(chunk)
    this.acknowledge()
  }

  onGrowth(listener: () => void): void {
    this.handleGrowth = listener
    listener()
  }

  receive(chunk: OutputChunk & { end: number }): void {
    this.received = chunk.end
    if (this.handleData === null) {
      this.chunks.push(chunk)
      return
    }
    this.handleData(chunk)
    this.acknowledge()
  }

  grow(counters: CaptureCounters): void {
    this.count(counters)
    this.handleGrowth?.()
  }

  end(exit: ManagedExit): void {
    this.exited = exit
    this.settle(exit)
  }

  exit(): Promise<ManagedExit> {
    return this.ending
  }

  acceptsInput(): boolean {
    return this.input
  }

  writeInput(bytes: Uint8Array): boolean {
    if (this.released || !this.input || this.inputClosed || !this.running) return false
    const data = Buffer.from(bytes).toString('base64')
    this.send({ type: EKeeperRequest.Write, id: this.id, data })
    return true
  }

  closeInput(): void {
    if (!this.input) return
    this.inputClosed = true
    this.send({ type: EKeeperRequest.CloseInput, id: this.id })
  }

  kill(): void {
    this.send({ type: EKeeperRequest.Kill, id: this.id, now: false })
  }

  killNow(): void {
    this.send({ type: EKeeperRequest.Kill, id: this.id, now: true })
  }

  setMeta(meta: unknown): void {
    this.meta = meta
    this.send({ type: EKeeperRequest.SetMeta, id: this.id, meta })
  }

  async redirect(args: {
    capture: KeeperCapture
    meta: unknown
  }): Promise<{ stored: number; lost: boolean }> {
    if (this.released) return { stored: 0, lost: false }
    const reply = await this.wire.confirm(
      (req) => ({
        type: EKeeperRequest.Redirect,
        req,
        id: this.id,
        capture: args.capture,
        meta: args.meta,
      }),
      () => {
        this.meta = args.meta
        this.total = 0
        this.stored = 0
      },
    )
    return { stored: reply.stored ?? 0, lost: reply.lost ?? false }
  }

  release(): void {
    this.send({ type: EKeeperRequest.Release, id: this.id })
    this.released = true
  }

  private send(request: KeeperRequest): void {
    if (!this.released) this.wire.send(request)
  }

  private acknowledge(): void {
    if (this.received === 0) return
    this.send({ type: EKeeperRequest.Ack, id: this.id, bytes: this.received })
  }

  private count(counters: CaptureCounters): void {
    this.total = counters.total
    this.stored = counters.stored
    this.lost = counters.lost
    this.diskFullAt = counters.diskFullAt
  }
}
