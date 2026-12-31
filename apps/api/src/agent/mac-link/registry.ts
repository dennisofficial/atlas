import type { LogPort } from '@dltech/atlas-observability'
import type { MacClientFrame, MacHostFrame, MacRelayFrame } from '@dltech/atlas-protocol/mac-link'

import { MacOfflineError, type MacChannel, type MacLink, type MacOpenArgs } from './port'
import { OpenChannel } from './open-channel'
import type { MacLinkRelay } from './relay'
import { awaitMacReturn } from './await-return'
import type { MacReturnWait } from './port'

export { MAC_OPEN_TIMEOUT_MS } from './open-channel'

const OFFLINE_RETRY_MS = 250

const MAC_DISCONNECTED = 'mac-disconnected'

export type MacSocket = {
  send(frame: MacHostFrame): void
  close(code: number, reason: string): void
}

type Holder = {
  deviceId: string
  socket: MacSocket
}

type Route = { userId: string; owner: string }

type Subscription = { ready: Promise<() => Promise<void>>; refs: number }

type MacLinkRegistryArgs = {
  relay: MacLinkRelay
  instanceId: string
  log?: LogPort | undefined
  now?: (() => number) | undefined
  timers?: { setTimeout: typeof setTimeout; clearTimeout: typeof clearTimeout } | undefined
}

type SettledFrame = Extract<MacClientFrame, { type: 'opened' | 'open-failed' | 'rpc' | 'closed' }>

type RelayedFrame = Extract<MacHostFrame, { type: 'open' | 'rpc' | 'close' }>

const settles = (frame: MacHostFrame | MacClientFrame): frame is SettledFrame =>
  frame.type === 'opened' ||
  frame.type === 'open-failed' ||
  frame.type === 'rpc' ||
  frame.type === 'closed'

export class MacLinkRegistry implements MacLink {
  private readonly args: MacLinkRegistryArgs
  private readonly placeholders = new Map<string, Holder>()
  private readonly opened = new Map<string, OpenChannel>()
  private readonly routes = new Map<string, Route>()
  private readonly subscriptions = new Map<string, Subscription>()

  constructor(args: MacLinkRegistryArgs) {
    this.args = args
  }

  async attach(args: { userId: string; deviceId: string; socket: MacSocket }): Promise<void> {
    const previous = this.placeholders.get(args.userId)
    if (previous !== undefined) {
      this.placeholders.delete(args.userId)
      previous.socket.close(4409, 'replaced')
      this.finishChannelsOf(args.userId, MAC_DISCONNECTED)
    }
    await this.args.relay.claim(args.userId, {
      instanceId: this.args.instanceId,
      deviceId: args.deviceId,
    })
    if (previous === undefined) await this.retain(args.userId)
    this.placeholders.set(args.userId, { deviceId: args.deviceId, socket: args.socket })
    args.socket.send({ type: 'ready', deviceId: args.deviceId })
    await this.args.relay.announce(args.userId).catch((error: unknown) => this.logError(error))
  }

  async detach(userId: string, socket: MacSocket): Promise<void> {
    const holder = this.placeholders.get(userId)
    if (holder === undefined || holder.socket !== socket) return
    this.placeholders.delete(userId)
    this.finishChannelsOf(userId, MAC_DISCONNECTED)
    await this.args.relay.release(userId, this.args.instanceId)
    await this.release(userId)
  }

  async touch(userId: string): Promise<void> {
    const holder = this.placeholders.get(userId)
    if (holder === undefined) return
    await this.args.relay.claim(userId, {
      instanceId: this.args.instanceId,
      deviceId: holder.deviceId,
    })
  }

  async handleSocketFrame(userId: string, frame: MacClientFrame): Promise<void> {
    if (!settles(frame)) return
    if (this.applyLocally({ userId, frame })) return
    const route = this.routes.get(frame.channelId)
    if (route?.userId === userId) {
      if (frame.type === 'closed' || frame.type === 'open-failed')
        this.routes.delete(frame.channelId)
      await this.args.relay.publish(userId, {
        origin: this.args.instanceId,
        target: route.owner,
        frame,
      })
      return
    }
    if (frame.type === 'rpc')
      this.sendToHolder(userId, { type: 'close', channelId: frame.channelId })
  }

  async online(userId: string, wait?: MacReturnWait): Promise<boolean> {
    if ((await this.args.relay.presence(userId)) !== undefined) return true
    if (wait === undefined) return false
    return await awaitMacReturn({
      userId,
      ...wait,
      relay: this.args.relay,
      timers: this.timers,
    }).catch((error: unknown) => {
      this.logError(error)
      return false
    })
  }

  async open(args: MacOpenArgs): Promise<MacChannel> {
    await this.awaitPresence(args.userId, args.waitMs)
    const retain = !this.placeholders.has(args.userId)
    if (retain) await this.retain(args.userId)
    const channelId = crypto.randomUUID()
    const channel = new OpenChannel({
      userId: args.userId,
      retain,
      waitMs: args.waitMs,
      timers: this.timers,
      send: (message) => {
        this.sendToMac(args.userId, { type: 'rpc', channelId, message }).catch((error: unknown) => {
          this.finishChannel(channelId, MAC_DISCONNECTED)
          this.logError(error)
        })
      },
      close: (reason) => {
        this.sendToMac(args.userId, { type: 'close', channelId }).catch((error: unknown) =>
          this.logError(error),
        )
        this.finishChannel(channelId, reason)
      },
    })
    this.opened.set(channelId, channel)
    try {
      await this.sendToMac(args.userId, { type: 'open', channelId, server: args.server })
    } catch (error) {
      this.finishChannel(channelId, 'open failed')
      throw error
    }
    return await channel.opened
  }

  async close(): Promise<void> {
    for (const [userId, holder] of [...this.placeholders]) {
      this.placeholders.delete(userId)
      holder.socket.close(1001, 'going away')
      this.finishChannelsOf(userId, MAC_DISCONNECTED)
    }
    for (const [channelId, channel] of [...this.opened]) {
      await this.sendToMac(channel.userId, { type: 'close', channelId }).catch((error: unknown) =>
        this.logError(error),
      )
      this.finishChannel(channelId, MAC_DISCONNECTED)
    }
    for (const userId of [...this.subscriptions.keys()]) await this.release(userId, true)
    this.routes.clear()
  }

  async beforeApplicationShutdown(): Promise<void> {
    await this.close()
    await this.args.relay.close()
  }

  private async awaitPresence(userId: string, waitMs: number): Promise<void> {
    const deadline = this.now() + waitMs
    for (;;) {
      if ((await this.args.relay.presence(userId)) !== undefined) return
      if (this.now() >= deadline) throw new MacOfflineError(waitMs)
      await this.sleep(OFFLINE_RETRY_MS)
    }
  }

  private applyLocally({ userId, frame }: { userId: string; frame: SettledFrame }): boolean {
    const channel = this.opened.get(frame.channelId)
    if (channel?.userId !== userId) return false
    switch (frame.type) {
      case 'rpc':
        channel.deliver(frame.message)
        return true
      case 'opened':
        channel.resolve()
        return true
      case 'open-failed':
      case 'closed':
        this.finishChannel(frame.channelId, frame.reason)
        return true
    }
  }

  private handleRelay(userId: string, frame: MacRelayFrame): void {
    if (frame.target !== this.args.instanceId) return
    const incoming = frame.frame
    if (incoming.type === 'pong') return
    if (settles(incoming) && this.applyLocally({ userId, frame: incoming })) return
    const { channelId } = incoming
    if (incoming.type === 'open') {
      this.routes.set(channelId, { userId, owner: frame.origin })
    } else {
      if (incoming.type !== 'rpc' && incoming.type !== 'close') return
      const route = this.routes.get(channelId)
      if (route?.userId !== userId || route.owner !== frame.origin) return
      if (incoming.type === 'close') this.routes.delete(channelId)
    }
    this.sendToHolder(userId, incoming)
  }

  private sendToHolder(userId: string, frame: MacHostFrame): void {
    this.placeholders.get(userId)?.socket.send(frame)
  }

  private async sendToMac(userId: string, frame: RelayedFrame): Promise<void> {
    const holder = this.placeholders.get(userId)
    if (holder !== undefined) {
      holder.socket.send(frame)
      return
    }
    const presence = await this.args.relay.presence(userId)
    if (presence === undefined) throw new MacOfflineError(0)
    await this.args.relay.publish(userId, {
      origin: this.args.instanceId,
      target: presence.instanceId,
      frame,
    })
  }

  private async retain(userId: string): Promise<void> {
    let current = this.subscriptions.get(userId)
    if (current === undefined) {
      const ready = this.args.relay.listen(userId, (frame) => this.handleRelay(userId, frame))
      current = { ready, refs: 0 }
      this.subscriptions.set(userId, current)
    }
    current.refs += 1
    try {
      await current.ready
    } catch (error) {
      if (this.subscriptions.get(userId) === current) this.subscriptions.delete(userId)
      throw error
    }
  }

  private async release(userId: string, force = false): Promise<void> {
    const current = this.subscriptions.get(userId)
    if (current === undefined) return
    current.refs = force ? 0 : current.refs - 1
    if (current.refs > 0) return
    this.subscriptions.delete(userId)
    const unsubscribe = await current.ready
    await unsubscribe()
  }

  private finishChannelsOf(userId: string, reason: string): void {
    for (const [channelId, channel] of [...this.opened]) {
      if (channel.userId === userId) this.finishChannel(channelId, reason)
    }
    for (const [channelId, route] of this.routes) {
      if (route.userId !== userId) continue
      this.handleSocketFrame(userId, { type: 'closed', channelId, reason }).catch(
        (error: unknown) => this.logError(error),
      )
    }
  }

  private finishChannel(channelId: string, reason: string): void {
    const channel = this.opened.get(channelId)
    this.opened.delete(channelId)
    if (channel === undefined) return
    channel.finish(reason)
    if (channel.retain) {
      this.release(channel.userId).catch((error: unknown) => this.logError(error))
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      this.timers.setTimeout(resolve, ms)
    })
  }

  private now(): number {
    return this.args.now?.() ?? Date.now()
  }

  private get timers(): { setTimeout: typeof setTimeout; clearTimeout: typeof clearTimeout } {
    return this.args.timers ?? { setTimeout, clearTimeout }
  }

  private logError(error: unknown): void {
    this.args.log?.error({
      source: 'bus.mac-link',
      message: 'mac-link frame failed',
      data: { error: error instanceof Error ? error.message : String(error) },
    })
  }
}
