import type { JsonRpcMessage, MacLinkTransport } from '@dltech/atlas-protocol/mac-link'

export type MacChannel = {
  send(message: JsonRpcMessage): void
  onMessage(cb: (message: JsonRpcMessage) => void): void
  onClosed(cb: (reason: string) => void): void
  close(): void
}

export type MacOpenArgs = {
  userId: string
  sessionId?: string | undefined
  deviceId?: string | undefined
  server: { name: string; transport: MacLinkTransport }
  waitMs: number
}

export type MacReturnWait = { waitMs: number; signal: AbortSignal }

export enum EMacRoute {
  Ready = 'ready',
  Elsewhere = 'elsewhere',
  Offline = 'offline',
}

export type MacBinding = { deviceId: string; raw: string }

export type MacRoute =
  | { kind: EMacRoute.Ready; deviceId: string; moved: boolean; seen: MacBinding | undefined }
  | { kind: EMacRoute.Elsewhere }
  | { kind: EMacRoute.Offline }

export type MacRouteArgs = {
  userId: string
  sessionId: string
  wait: MacReturnWait
  mayMove: boolean
}

export type MacBindArgs = {
  userId: string
  sessionId: string
  deviceId: string
  seen: MacBinding | undefined
}

export type MacLink = {
  online(userId: string): Promise<boolean>
  route(args: MacRouteArgs): Promise<MacRoute>
  bind(args: MacBindArgs): Promise<boolean>
  open(args: MacOpenArgs): Promise<MacChannel>
}

export class MacOfflineError extends Error {
  constructor(readonly waitedMs: number) {
    super('Mac app offline')
    this.name = 'MacOfflineError'
  }
}

export class MacTransportError extends Error {
  constructor(readonly reason: string) {
    super(reason)
    this.name = 'MacTransportError'
  }
}

export const MAC_LINK = Symbol.for('atlas.agent-host.mac-link')

export const MAC_LINK_REGISTRY = Symbol.for('atlas.agent-host.mac-link-registry')

export const MAC_LINK_RELAY = Symbol.for('atlas.agent-host.mac-link-relay')

export const MAC_LINK_INSTANCE_ID = Symbol.for('atlas.agent-host.mac-link-instance-id')
