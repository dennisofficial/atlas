import { macLinkChannel } from '@dltech/atlas-protocol/mac-link'

import type { MacDevice } from './device-store'
import type { RelayedFrame, SettledFrame } from './frames'
import type { DeviceOfUser, Holders } from './holders'
import { OpenChannel } from './open-channel'
import { MacOfflineError, type MacChannel, type MacOpenArgs } from './port'
import { preferredDevice } from './preferred-device'
import type { MacLinkRelay } from './relay'
import type { Subscriptions } from './subscriptions'

const OFFLINE_RETRY_MS = 250

export const MAC_DISCONNECTED = 'mac-disconnected'

type Timers = Pick<typeof globalThis, 'setTimeout' | 'clearTimeout'>

type CallerChannelsArgs = {
  relay: MacLinkRelay
  instanceId: string
  holders: Holders
  subscriptions: Subscriptions
  listen: (userId: string) => Promise<void>
  timers: () => Timers
  now: () => number
  handleError: (error: unknown) => void
}

export class CallerChannels {
  private readonly args: CallerChannelsArgs
  private readonly opened = new Map<string, OpenChannel>()

  constructor(args: CallerChannelsArgs) {
    this.args = args
  }

  async open(args: MacOpenArgs): Promise<MacChannel> {
    const { userId, waitMs, server } = args
    const deviceId = await this.deviceFor(args)
    await this.args.listen(userId)
    const channelId = crypto.randomUUID()
    const send = (frame: RelayedFrame) => this.sendToMac({ userId, deviceId, frame })
    const channel = new OpenChannel({
      userId,
      deviceId,
      waitMs,
      timers: this.args.timers(),
      send: (message) => {
        send({ type: 'rpc', channelId, message }).catch((error: unknown) => {
          this.finish(channelId, MAC_DISCONNECTED)
          this.args.handleError(error)
        })
      },
      close: (reason) => {
        send({ type: 'close', channelId }).catch(this.args.handleError)
        this.finish(channelId, reason)
      },
    })
    this.opened.set(channelId, channel)
    try {
      await send({ type: 'open', channelId, server })
    } catch (error) {
      this.finish(channelId, 'open failed')
      throw error
    }
    return await channel.opened
  }

  apply({ userId, frame }: { userId: string; frame: SettledFrame }): boolean {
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
        this.finish(frame.channelId, frame.reason)
        return true
    }
  }

  finishOf({ userId, deviceId }: DeviceOfUser): void {
    for (const [channelId, channel] of [...this.opened]) {
      if (channel.userId === userId && channel.deviceId === deviceId)
        this.finish(channelId, MAC_DISCONNECTED)
    }
  }

  async closeAll(): Promise<void> {
    for (const [channelId, { userId, deviceId }] of [...this.opened]) {
      await this.sendToMac({ userId, deviceId, frame: { type: 'close', channelId } }).catch(
        this.args.handleError,
      )
      this.finish(channelId, MAC_DISCONNECTED)
    }
  }

  private async deviceFor({ userId, sessionId, deviceId, waitMs }: MacOpenArgs): Promise<string> {
    if (deviceId !== undefined) return deviceId
    const devices = await this.awaitDevices({ userId, waitMs })
    const bound =
      sessionId === undefined ? undefined : await this.args.relay.binding({ userId, sessionId })
    const chosen =
      devices.find((device) => device.deviceId === bound?.deviceId) ?? preferredDevice(devices)
    if (chosen === undefined) throw new MacOfflineError(waitMs)
    return chosen.deviceId
  }

  private async awaitDevices({
    userId,
    waitMs,
  }: {
    userId: string
    waitMs: number
  }): Promise<readonly MacDevice[]> {
    const deadline = this.args.now() + waitMs
    for (;;) {
      const devices = await this.args.relay.devices(userId)
      if (devices.length > 0) return devices
      if (this.args.now() >= deadline) throw new MacOfflineError(waitMs)
      await this.sleep(OFFLINE_RETRY_MS)
    }
  }

  private async sendToMac({
    userId,
    deviceId,
    frame,
  }: DeviceOfUser & { frame: RelayedFrame }): Promise<void> {
    const holder = this.args.holders.get({ userId, deviceId })
    if (holder !== undefined) {
      holder.socket.send(frame)
      return
    }
    const { instanceId, relay } = this.args
    const device = await relay.device({ userId, deviceId })
    if (device === undefined || device.instanceId === instanceId) throw new MacOfflineError(0)
    const message = { origin: instanceId, target: device.instanceId, frame }
    if (device.legacy) await relay.publish(userId, message)
    else await relay.publishToDevice({ userId, deviceId, message })
  }

  private finish(channelId: string, reason: string): void {
    const channel = this.opened.get(channelId)
    this.opened.delete(channelId)
    if (channel === undefined) return
    channel.finish(reason)
    this.args.subscriptions.release(macLinkChannel(channel.userId)).catch(this.args.handleError)
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      this.args.timers().setTimeout(resolve, ms)
    })
  }
}
