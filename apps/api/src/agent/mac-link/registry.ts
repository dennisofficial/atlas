import type { LogPort } from '@dltech/atlas-observability'
import {
  macLinkChannel,
  macLinkDeviceChannel,
  type MacClientFrame,
  type MacDeviceMessage,
  type MacRelayFrame,
} from '@dltech/atlas-protocol/mac-link'

import { CallerChannels } from './caller-channels'
import { settles } from './frames'
import { Holders, type DeviceOfUser, type Holder, type MacSocket } from './holders'
import type { MacBindArgs, MacChannel, MacLink, MacOpenArgs, MacRoute, MacRouteArgs } from './port'
import type { MacLinkRelay } from './relay'
import { relayedOpenTarget, SESSION_MAC_UNREADABLE, type OpenFrame } from './relayed-open'
import { RelayedRoutes } from './relayed-routes'
import { routeSession } from './route-session'
import { Subscriptions } from './subscriptions'

export { MAC_OPEN_TIMEOUT_MS } from './open-channel'
export type { MacSocket } from './holders'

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
  private readonly routes: RelayedRoutes
  private readonly subscriptions = new Subscriptions()
  private readonly channels: CallerChannels

  constructor(args: MacLinkRegistryArgs) {
    this.args = args
    this.routes = new RelayedRoutes({
      relay: args.relay,
      instanceId: args.instanceId,
      holders: this.holders,
    })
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
    const connectedAt = this.now()
    const { instanceId, relay } = this.args
    await this.retainHolder(of)
    const epoch = await relay
      .claim({ ...of, instanceId, connectedAt })
      .catch(async (error: unknown) => {
        await this.releaseHolder(of)
        throw error
      })
    const previous = this.holders.get(of)
    if (previous !== undefined && previous.epoch > epoch) {
      socket.close(4409, 'replaced')
      await this.releaseHolder(of)
      return
    }
    if (previous !== undefined) this.replace(previous)
    const holder = { ...of, socket, connectedAt, epoch }
    this.holders.set(holder)
    socket.send({ type: 'ready', deviceId })
    if (previous !== undefined) await this.releaseHolder(of)
    await Promise.all([
      relay.publishToDevice({ ...of, message: { origin: instanceId, supersededBy: epoch } }),
      relay.announce(userId),
    ]).catch((error: unknown) => this.logError(error))
    await this.renew(holder).catch((error: unknown) => this.logError(error))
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
    if (holder !== undefined) await this.renew(holder)
  }

  async activity({
    userId,
    deviceId,
    sessionId,
  }: DeviceOfUser & { sessionId?: string | undefined }): Promise<void> {
    if (this.holders.get({ userId, deviceId }) === undefined) return
    await this.args.relay.markActive({ userId, deviceId, at: this.now() })
    if (sessionId === undefined) return
    await this.args.relay.pin({ userId, sessionId, deviceId })
    await this.args.relay.announce(userId)
  }

  async handleSocketFrame({
    userId,
    deviceId,
    frame,
  }: DeviceOfUser & { frame: MacClientFrame }): Promise<void> {
    if (!settles(frame)) return
    if (this.channels.apply({ userId, frame })) return
    if (await this.routes.answer({ userId, frame })) return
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

  bind(args: MacBindArgs): Promise<boolean> {
    return this.args.relay.bind(args)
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

  private evict(holder: Holder): void {
    this.replace(holder)
    this.releaseHolder(holder).catch((error: unknown) => this.logError(error))
  }

  private async renew(holder: Holder): Promise<void> {
    const { socket: _socket, ...connection } = holder
    const owns = await this.args.relay.renew({ ...connection, instanceId: this.args.instanceId })
    if (!owns && this.holders.get(holder) === holder) this.evict(holder)
  }

  private handleUserFrame(userId: string, { target, origin, frame }: MacRelayFrame): void {
    if (target !== this.args.instanceId || frame.type === 'pong') return
    if (settles(frame) && this.channels.apply({ userId, frame })) return
    const local = this.holders.of(userId)
    if (
      frame.type !== 'open' ||
      (frame.server.transport.kind !== 'browser' && local.length === 1)
    ) {
      this.routes.forward({ userId, deviceId: local[0]?.deviceId, origin, frame })
      return
    }
    this.forwardRelayedOpen({ userId, origin, frame }).catch((error: unknown) =>
      this.logError(error),
    )
  }

  private async forwardRelayedOpen({
    userId,
    origin,
    frame,
  }: {
    userId: string
    origin: string
    frame: OpenFrame
  }): Promise<void> {
    const target = await relayedOpenTarget({
      userId,
      frame,
      relay: this.args.relay,
      held: () => this.holders.of(userId),
    }).catch((error: unknown) => {
      this.logError(error)
      return { refused: SESSION_MAC_UNREADABLE }
    })
    if ('deviceId' in target) {
      this.routes.forward({ userId, deviceId: target.deviceId, origin, frame })
      return
    }
    await this.args.relay.publish(userId, {
      origin: this.args.instanceId,
      target: origin,
      frame: { type: 'open-failed', channelId: frame.channelId, reason: target.refused },
    })
  }

  private handleDeviceMessage(of: DeviceOfUser, message: MacDeviceMessage): void {
    if ('supersededBy' in message) {
      const holder = this.holders.get(of)
      if (holder !== undefined && holder.epoch < message.supersededBy) this.evict(holder)
      return
    }
    if (message.target !== this.args.instanceId) return
    this.routes.forward({ ...of, origin: message.origin, frame: message.frame })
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
    this.routes.finishOf({
      of: { userId, deviceId },
      handleError: (error) => this.logError(error),
    })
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
