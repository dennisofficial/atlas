import type { JsonRpcMessage } from '@dltech/atlas-protocol/mac-link'

import { MacTransportError, type MacChannel } from './port'

export const MAC_OPEN_TIMEOUT_MS = 15_000

type Timers = Pick<typeof globalThis, 'setTimeout' | 'clearTimeout'>

export class OpenChannel {
  readonly userId: string
  readonly deviceId: string
  readonly opened: Promise<MacChannel>
  private readonly pending = Promise.withResolvers<MacChannel>()
  private readonly messages = new Set<(message: JsonRpcMessage) => void>()
  private readonly closed = new Set<(reason: string) => void>()
  private readonly clearDeadline: () => void
  private readonly facade: MacChannel
  private reason?: string

  constructor(args: {
    userId: string
    deviceId: string
    waitMs: number
    timers: Timers
    send: (message: JsonRpcMessage) => void
    close: (reason: string) => void
  }) {
    this.userId = args.userId
    this.deviceId = args.deviceId
    this.opened = this.pending.promise
    this.opened.catch(() => undefined)
    const timeoutMs =
      args.waitMs > 0 ? Math.min(args.waitMs, MAC_OPEN_TIMEOUT_MS) : MAC_OPEN_TIMEOUT_MS
    const timer = args.timers.setTimeout(
      () => args.close('the Mac did not open the server in time'),
      timeoutMs,
    )
    this.clearDeadline = () => args.timers.clearTimeout(timer)
    this.facade = {
      send: (message) => {
        if (this.reason === undefined) args.send(message)
      },
      close: () => {
        if (this.reason === undefined) args.close('closed by the caller')
      },
      onMessage: (cb) => {
        if (this.reason === undefined) this.messages.add(cb)
      },
      onClosed: (cb) => {
        if (this.reason !== undefined) return cb(this.reason)
        this.closed.add(cb)
      },
    }
  }

  resolve(): void {
    this.clearDeadline()
    this.pending.resolve(this.facade)
  }

  deliver(message: JsonRpcMessage): void {
    for (const listener of [...this.messages]) listener(message)
  }

  finish(reason: string): void {
    this.reason = reason
    this.clearDeadline()
    this.pending.reject(new MacTransportError(reason))
    for (const listener of [...this.closed]) listener(reason)
    this.closed.clear()
    this.messages.clear()
  }
}
