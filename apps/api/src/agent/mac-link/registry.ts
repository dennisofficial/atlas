import type { LogPort } from '@dltech/atlas-observability'
import {
  macLinkChannel,
  macLinkDeviceChannel,
  type MacClientFrame,
  type MacDeviceMessage,
  type MacRelayFrame,
} from '@dltech/atlas-protocol/mac-link'

import { CallerChannels, MAC_DISCONNECTED } from './caller-channels'
import { settles } from './frames'
import { Holders, type DeviceOfUser, type Holder, type MacSocket } from './holders'
import type { MacChannel, MacLink, MacOpenArgs, MacPinArgs, MacRoute, MacRouteArgs } from './port'
import type { MacLinkRelay } from './relay'
import { routeSession } from './route-session'
import { Subscriptions } from './subscriptions'

export { MAC_OPEN_TIMEOUT_MS } from './open-channel'
export type { MacSocket } from './holders'

type Route = DeviceOfUser & { owner: string }

type Timers = Pick<typeof globalThis, 'setTimeout' | 'clearTimeout'>

type MacLinkRegistryArgs = {
  relay: MacLinkRelay
  instanceId: string
  log?: LogPort | undefined
  now?: (() => number) | undefined
  timers?: Timers | undefined
}

export class MacLinkRegistry implements MacLink {
  private readonly args: MacLinkRegistryArgs
  private readonly holders = new Holders()
  private readonly routes = new Map<string, Route>()
  private readonly subscriptions = new Subscriptions()
  private readonly channels: CallerChannels

  constructor(args: MacLinkRegistryArgs) {
    this.args = args
    this.channels = new CallerChannels({
      relay: args.relay,
      instanceId: args.instanceId,
      holders: this.holders,
      subscriptions: this.subscriptions,
      listen: (userId) => this.listenForUser(userId),
      timers: () => this.timers,
      now: () => this.now(),
      handleError: (error) => this.logError(error),
    })
  }

  async attach({ userId, deviceId, socket }: DeviceOfUser & { socket: MacSocket }): Promise<void> {
    const of = { userId, deviceId }
    const previous = this.holders.get(of)
    if (previous !== undefined) this.replace(previous)
    else await this.retainHolder(of)
    const connectedAt = this.now()
    const { instanceId, relay } = this.args
    await relay.claim({ ...of, instanceId, connectedAt, takeover: true })
    this.holders.set({ ...of, socket, connectedAt })
    socket.send({ type: 'ready', deviceId })
    await Promise.all([
      relay.publishToDevice({
        ...of,
        message: { origin: instanceId, replacedBefore: connectedAt },
      }),
      relay.announce(userId),
    ]).catch((error: unknown) => this.logError(error))
  }

  async detach({ userId, socket }: { userId: string; socket: MacSocket }): Promise<void> {
    const holder = this.holders.of(userId).find((each) => each.socket === socket)
    if (holder === undefined) return
    this.forget(holder)
    await this.args.relay.release({ ...holder, instanceId: this.args.instanceId })
    await this.releaseHolder(holder)
  }

  async touch({ userId, deviceId }: DeviceOfUser): Promise<void> {
    const holder = this.holders.get({ userId, deviceId })
    if (holder === undefined) return
    const { connectedAt } = holder
    const { instanceId, relay } = this.args
    await relay.claim({ userId, deviceId, instanceId, connectedAt, takeover: false })
  }

  async activity({
    userId,
    deviceId,
    sessionId,
  }: DeviceOfUser & { sessionId?: string | undefined }): Promise<void> {
    if (this.holders.get({ userId, deviceId }) === undefined) return
    await this.args.relay.markActive({ userId, deviceId, at: this.now() })
    if (sessionId !== undefined) await this.args.relay.pin({ userId, sessionId, deviceId })
  }

  async handleSocketFrame({
    userId,
    deviceId,
    frame,
  }: DeviceOfUser & { frame: MacClientFrame }): Promise<void> {
    if (!settles(frame)) return
    if (this.channels.apply({ userId, frame })) return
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
      this.holders
        .get({ userId, deviceId })
        ?.socket.send({ type: 'close', channelId: frame.channelId })
  }

  async online(userId: string): Promise<boolean> {
    return (await this.args.relay.devices(userId)).length > 0
  }

  route(args: MacRouteArgs): Promise<MacRoute> {
    return routeSession({
      ...args,
      relay: this.args.relay,
      timers: this.timers,
      handleError: (error) => this.logError(error),
    })
  }

  async pin(args: MacPinArgs): Promise<void> {
    await this.args.relay.pin(args).catch((error: unknown) => this.logError(error))
  }

  open(args: MacOpenArgs): Promise<MacChannel> {
    return this.channels.open(args)
  }

  async close(): Promise<void> {
    for (const holder of this.holders.all()) {
      this.forget(holder)
      holder.socket.close(1001, 'going away')
      await this.args.relay
        .release({ ...holder, instanceId: this.args.instanceId })
        .catch((error: unknown) => this.logError(error))
    }
    await this.channels.closeAll()
    await this.subscriptions.releaseAll()
    this.routes.clear()
  }

  async beforeApplicationShutdown(): Promise<void> {
    await this.close()
    await this.args.relay.close()
  }

  private replace(holder: Holder): void {
    this.forget(holder)
    holder.socket.close(4409, 'replaced')
  }

  private forget(holder: Holder): void {
    this.holders.delete(holder)
    this.finishChannelsOf(holder)
  }

  private evict({ before, ...of }: DeviceOfUser & { before: number }): void {
    const holder = this.holders.get(of)
    if (holder === undefined || holder.connectedAt >= before) return
    this.replace(holder)
    this.releaseHolder(holder).catch((error: unknown) => this.logError(error))
  }

  private handleUserFrame(userId: string, { target, origin, frame }: MacRelayFrame): void {
    if (target !== this.args.instanceId || frame.type === 'pong') return
    if (settles(frame) && this.channels.apply({ userId, frame })) return
    const local = this.holders.of(userId)
    if (frame.type !== 'open' || local.length === 1) {
      this.forward({ userId, deviceId: local[0]?.deviceId, origin, frame })
      return
    }
    this.args.relay
      .legacyDeviceId(userId)
      .then((deviceId) => this.forward({ userId, deviceId, origin, frame }))
      .catch((error: unknown) => this.logError(error))
  }

  private handleDeviceMessage(of: DeviceOfUser, message: MacDeviceMessage): void {
    if ('replacedBefore' in message) {
      this.evict({ ...of, before: message.replacedBefore })
      return
    }
    if (message.target !== this.args.instanceId) return
    this.forward({ ...of, origin: message.origin, frame: message.frame })
  }

  private forward({
    userId,
    deviceId,
    origin,
    frame,
  }: {
    userId: string
    deviceId: string | undefined
    origin: string
    frame: MacRelayFrame['frame']
  }): void {
    if (frame.type !== 'open' && frame.type !== 'rpc' && frame.type !== 'close') return
    if (frame.type === 'open') {
      if (deviceId === undefined) return
      this.routes.set(frame.channelId, { userId, deviceId, owner: origin })
    }
    const route = this.routes.get(frame.channelId)
    if (route?.userId !== userId || route.owner !== origin) return
    if (frame.type === 'close') this.routes.delete(frame.channelId)
    this.holders.get(route)?.socket.send(frame)
  }

  private listenForUser(userId: string): Promise<void> {
    return this.subscriptions.retain(macLinkChannel(userId), () =>
      this.args.relay.listen(userId, (frame) => this.handleUserFrame(userId, frame)),
    )
  }

  private async retainHolder(of: DeviceOfUser): Promise<void> {
    await this.listenForUser(of.userId)
    await this.subscriptions.retain(macLinkDeviceChannel(of), () =>
      this.args.relay.listenDevice(of, (message) => this.handleDeviceMessage(of, message)),
    )
  }

  private async releaseHolder({ userId, deviceId }: DeviceOfUser): Promise<void> {
    await this.subscriptions.release(macLinkDeviceChannel({ userId, deviceId }))
    await this.subscriptions.release(macLinkChannel(userId))
  }

  private finishChannelsOf({ userId, deviceId }: DeviceOfUser): void {
    this.channels.finishOf({ userId, deviceId })
    for (const [channelId, route] of this.routes) {
      if (route.userId !== userId || route.deviceId !== deviceId) continue
      this.handleSocketFrame({
        userId,
        deviceId,
        frame: { type: 'closed', channelId, reason: MAC_DISCONNECTED },
      }).catch((error: unknown) => this.logError(error))
    }
  }

  private now(): number {
    return this.args.now?.() ?? Date.now()
  }

  private get timers(): Timers {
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
