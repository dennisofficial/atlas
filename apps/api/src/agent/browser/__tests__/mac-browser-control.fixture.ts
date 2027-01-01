import { EBrowserAction, type JsonRpcMessage } from '@dltech/atlas-protocol/mac-link'

import {
  EMacRoute,
  type MacBindArgs,
  type MacChannel,
  type MacLink,
  type MacOpenArgs,
  type MacRoute,
  type MacRouteArgs,
} from '../../mac-link/port'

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
  route?: MacRoute
  channel?: FakeChannel
  opened?: MacOpenArgs[]
  routed?: MacRouteArgs[]
  pinned?: MacBindArgs[]
}): MacLink => ({
  online: async () => args.online ?? true,
  route: async (routeArgs) => {
    args.routed?.push(routeArgs)
    if (args.online === false) return { kind: EMacRoute.Offline }
    return args.route ?? { kind: EMacRoute.Ready, deviceId: 'mac-1', moved: false, seen: undefined }
  },
  bind: async (bindArgs) => {
    args.pinned?.push(bindArgs)
    return true
  },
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
