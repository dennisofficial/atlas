import { EBrowserAction, type JsonRpcMessage } from '@dltech/atlas-protocol/mac-link'

import type { MacChannel, MacLink, MacOpenArgs } from '../../mac-link/port'

export type Reply = (message: JsonRpcMessage) => void

export class FakeChannel implements MacChannel {
  readonly sent: JsonRpcMessage[] = []
  closed = false
  private readonly messages = new Set<(message: JsonRpcMessage) => void>()
  private readonly closedListeners = new Set<(reason: string) => void>()

  constructor(private readonly reply?: Reply) {}

  send(message: JsonRpcMessage): void {
    this.sent.push(message)
    this.reply?.(message)
  }

  onMessage(cb: (message: JsonRpcMessage) => void): void {
    this.messages.add(cb)
  }

  onClosed(cb: (reason: string) => void): void {
    this.closedListeners.add(cb)
  }

  close(): void {
    this.closed = true
  }

  deliver(message: JsonRpcMessage): void {
    for (const cb of [...this.messages]) cb(message)
  }

  endFromMac(reason: string): void {
    for (const cb of [...this.closedListeners]) cb(reason)
  }
}

export const macLinkOf = (args: {
  online?: boolean
  channel?: FakeChannel
  opened?: MacOpenArgs[]
}): MacLink => ({
  online: async () => args.online ?? true,
  open: async (openArgs) => {
    args.opened?.push(openArgs)
    if (args.channel === undefined) throw new Error('no channel')
    return args.channel
  },
})

export const runArgs = () => ({
  callId: 'call-1',
  input: { action: EBrowserAction.Tabs } as const,
  signal: new AbortController().signal,
  onStarted: () => undefined,
})

export const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))
