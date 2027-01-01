import type { MacRelayFrame } from '@dltech/atlas-protocol/mac-link'

import { MAC_DISCONNECTED } from './caller-channels'
import type { SettledFrame } from './frames'
import type { DeviceOfUser, Holders } from './holders'
import type { MacLinkRelay } from './relay'

type Route = DeviceOfUser & { owner: string }

export class RelayedRoutes {
  private readonly routes = new Map<string, Route>()

  constructor(
    private readonly args: { relay: MacLinkRelay; instanceId: string; holders: Holders },
  ) {}

  forward({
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
    this.args.holders.get(route)?.socket.send(frame)
  }

  async answer({ userId, frame }: { userId: string; frame: SettledFrame }): Promise<boolean> {
    const route = this.routes.get(frame.channelId)
    if (route?.userId !== userId) return false
    if (frame.type === 'closed' || frame.type === 'open-failed') this.routes.delete(frame.channelId)
    await this.args.relay.publish(userId, {
      origin: this.args.instanceId,
      target: route.owner,
      frame,
    })
    return true
  }

  finishOf({
    of: { userId, deviceId },
    handleError,
  }: {
    of: DeviceOfUser
    handleError: (error: unknown) => void
  }): void {
    for (const [channelId, route] of this.routes) {
      if (route.userId !== userId || route.deviceId !== deviceId) continue
      this.answer({
        userId,
        frame: { type: 'closed', channelId, reason: MAC_DISCONNECTED },
      }).catch(handleError)
    }
  }

  clear(): void {
    this.routes.clear()
  }
}
