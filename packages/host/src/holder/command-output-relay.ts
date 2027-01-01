import {
  COMMAND_OUTPUT_TAIL_CHARACTERS,
  type CommandOutputFrame,
  type CommandOutputInput,
  type CommandOutputWatch,
} from '@dltech/atlas-protocol'

import type { HostTimers } from './ports'

export const COMMAND_OUTPUT_FLUSH_MS = 100

export type CommandOutputTail = { push(text: string): void; close(): void }

export type CommandOutputPort = {
  open(args: CommandOutputInput & { epoch: number }): CommandOutputTail
}

export type CommandOutputBusPort = {
  onWatch(listener: (watch: CommandOutputWatch) => void): () => void
  publish(args: { call: CommandOutputInput; frame: CommandOutputFrame }): Promise<void>
}

type RunningOutput = {
  call: CommandOutputInput
  epoch: number
  source: string
  text: string
  end: number
  sent: number
  timer: unknown
}

const keyOf = (call: CommandOutputInput): string => `${call.sessionId}:${call.callId}`

export class CommandOutputRelay implements CommandOutputPort {
  private readonly running = new Map<string, RunningOutput>()
  private readonly leases = new Map<string, Map<string, number>>()

  constructor(
    private readonly args: {
      bus: CommandOutputBusPort
      timers: Pick<HostTimers, 'now' | 'setTimeout' | 'clearTimeout'>
      newSource(): string
    },
  ) {
    args.bus.onWatch((watch) => this.receive(watch))
  }

  open(call: CommandOutputInput & { epoch: number }): CommandOutputTail {
    const key = keyOf(call)
    const output: RunningOutput = {
      call: { sessionId: call.sessionId, callId: call.callId },
      epoch: call.epoch,
      source: this.args.newSource(),
      text: '',
      end: 0,
      sent: 0,
      timer: undefined,
    }
    this.running.set(key, output)
    return {
      push: (text) => {
        if (this.running.get(key) === output) this.push({ key, output, text })
      },
      close: () => {
        if (this.running.get(key) !== output) return
        if (this.isWatched(key)) this.flush(output)
        this.disarm(output)
        this.running.delete(key)
      },
    }
  }

  runningCount(): number {
    return this.running.size
  }

  leaseCount(): number {
    return this.leases.size
  }

  private push(args: { key: string; output: RunningOutput; text: string }): void {
    const { key, output } = args
    if (args.text === '') return
    output.end += args.text.length
    output.text += args.text
    if (output.text.length > COMMAND_OUTPUT_TAIL_CHARACTERS * 2) {
      output.text = output.text.slice(-COMMAND_OUTPUT_TAIL_CHARACTERS)
    }
    if (output.timer !== undefined || !this.isWatched(key)) return
    output.timer = this.args.timers.setTimeout(() => {
      output.timer = undefined
      this.flush(output)
    }, COMMAND_OUTPUT_FLUSH_MS)
  }

  private receive(watch: CommandOutputWatch): void {
    const now = this.args.timers.now()
    this.dropExpired(now)
    const key = keyOf(watch)
    const watchers = this.leases.get(key) ?? new Map<string, number>()
    watchers.set(watch.watcherId, now + watch.ttlMs)
    this.leases.set(key, watchers)
    const output = this.running.get(key)
    if (output === undefined) return
    const seen = watch.seen?.source === output.source ? watch.seen.end : 0
    output.sent = Math.min(output.sent, seen)
    this.flush(output)
  }

  private dropExpired(now: number): void {
    for (const [key, watchers] of this.leases) {
      for (const [watcherId, until] of watchers) if (until <= now) watchers.delete(watcherId)
      if (watchers.size === 0) this.leases.delete(key)
    }
  }

  private isWatched(key: string): boolean {
    const watchers = this.leases.get(key)
    if (watchers === undefined) return false
    const now = this.args.timers.now()
    for (const until of watchers.values()) if (until > now) return true
    return false
  }

  private flush(output: RunningOutput): void {
    const kept = Math.min(output.text.length, COMMAND_OUTPUT_TAIL_CHARACTERS)
    const offset = Math.max(output.sent, output.end - kept)
    if (offset >= output.end) return
    output.sent = output.end
    void this.args.bus
      .publish({
        call: output.call,
        frame: {
          epoch: output.epoch,
          source: output.source,
          offset,
          text: output.text.slice(output.text.length - (output.end - offset)),
        },
      })
      .catch(() => undefined)
  }

  private disarm(output: RunningOutput): void {
    if (output.timer === undefined) return
    this.args.timers.clearTimeout(output.timer)
    output.timer = undefined
  }
}
