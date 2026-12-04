import {
  TERMINAL_STREAM_BUFFER_BYTES,
  type TerminalExitEvent,
  type TerminalOutputEvent,
  type TerminalReadResult,
  type TerminalSocketServerFrame,
} from '@dltech/atlas-protocol'

import { TerminalRegistry, type HeldTerminal, type Scrollback } from './registry'

export type TerminalHubEvent = TerminalOutputEvent | TerminalExitEvent

export type TerminalHubListener = (frame: TerminalSocketServerFrame) => void

const frameOf = (event: TerminalHubEvent): TerminalSocketServerFrame =>
  event.type === 'terminal.output'
    ? { t: 'output', terminalId: event.terminalId, offset: event.offset, data: event.data }
    : { t: 'exit', terminalId: event.terminalId, exitCode: event.exitCode, signal: event.signal }

export type TerminalOutbound = {
  push(frame: TerminalSocketServerFrame): void
  flush(): void
}

export const createTerminalOutbound = (args: {
  send(frame: TerminalSocketServerFrame): void
  capacity?: number | undefined
}): TerminalOutbound => {
  const capacity = args.capacity ?? TERMINAL_STREAM_BUFFER_BYTES
  const announced = new Set<string>()
  let frames: TerminalSocketServerFrame[] = []
  let bytes = 0
  let scheduled = false

  const drain = (): void => {
    scheduled = false
    const pending = frames
    frames = []
    bytes = 0
    for (const frame of pending) {
      if (frame.t === 'output') announced.delete(frame.terminalId)
      args.send(frame)
    }
  }

  const schedule = (): void => {
    if (scheduled) return
    scheduled = true
    queueMicrotask(drain)
  }

  const drop = (frame: { terminalId: string; offset: number }): void => {
    if (announced.has(frame.terminalId)) return
    announced.add(frame.terminalId)
    frames.push({ t: 'gap', terminalId: frame.terminalId, offset: frame.offset })
  }

  return {
    push: (frame) => {
      if (frame.t === 'output') {
        if (bytes + frame.data.length > capacity) {
          drop(frame)
          schedule()
          return
        }
        bytes += frame.data.length
      }
      frames.push(frame)
      schedule()
    },
    flush: () => {
      if (frames.length === 0) return
      drain()
    },
  }
}

export class TerminalHub {
  private readonly registry = new TerminalRegistry()
  private readonly listeners = new Map<string, Set<TerminalHubListener>>()

  size(): number {
    return this.registry.size()
  }

  has(terminalId: string): boolean {
    return this.registry.has(terminalId)
  }

  add(args: { terminalId: string; held: HeldTerminal }): void {
    this.registry.add(args)
  }

  markExited(terminalId: string): void {
    this.registry.markExited(terminalId)
  }

  require(terminalId: string): HeldTerminal {
    return this.registry.require(terminalId)
  }

  scrollbackOf(terminalId: string): Scrollback {
    return this.registry.scrollbackOf(terminalId)
  }

  write(args: { terminalId: string; data: string }): void {
    this.require(args.terminalId).spawned.write(args.data)
  }

  resize(args: { terminalId: string; cols: number; rows: number }): void {
    this.require(args.terminalId).spawned.resize({ cols: args.cols, rows: args.rows })
  }

  read(args: { terminalId: string; offset: number }): TerminalReadResult {
    const scrollback = this.scrollbackOf(args.terminalId)
    const { offset, bytes } = scrollback.slice({ from: args.offset })
    return {
      offset,
      data: Buffer.from(bytes).toString('base64'),
      totalBytes: scrollback.total,
      exited: scrollback.exited(),
    }
  }

  subscribe(args: { terminalId: string; listener: TerminalHubListener }): () => void {
    const held = this.listeners.get(args.terminalId) ?? new Set<TerminalHubListener>()
    held.add(args.listener)
    this.listeners.set(args.terminalId, held)
    return () => {
      held.delete(args.listener)
      if (held.size === 0) this.listeners.delete(args.terminalId)
    }
  }

  fanout(event: TerminalHubEvent): void {
    const listeners = this.listeners.get(event.terminalId)
    if (listeners === undefined) return
    const frame = frameOf(event)
    for (const listener of [...listeners]) listener(frame)
  }

  async closeAll(): Promise<void> {
    await this.registry.closeAll()
  }
}
