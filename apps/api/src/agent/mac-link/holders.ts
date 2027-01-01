import type { MacHostFrame } from '@dltech/atlas-protocol/mac-link'

export type MacSocket = {
  send(frame: MacHostFrame): void
  close(code: number, reason: string): void
}

export type DeviceOfUser = { userId: string; deviceId: string }

export type Holder = DeviceOfUser & { socket: MacSocket; connectedAt: number; epoch: number }

export class Holders {
  private readonly held = new Map<string, Map<string, Holder>>()

  get({ userId, deviceId }: DeviceOfUser): Holder | undefined {
    return this.held.get(userId)?.get(deviceId)
  }

  of(userId: string): readonly Holder[] {
    return [...(this.held.get(userId)?.values() ?? [])]
  }

  all(): readonly Holder[] {
    return [...this.held.keys()].flatMap((userId) => this.of(userId))
  }

  set(holder: Holder): void {
    const devices = this.held.get(holder.userId) ?? new Map<string, Holder>()
    devices.set(holder.deviceId, holder)
    this.held.set(holder.userId, devices)
  }

  delete({ userId, deviceId }: DeviceOfUser): void {
    const devices = this.held.get(userId)
    devices?.delete(deviceId)
    if (devices?.size === 0) this.held.delete(userId)
  }
}
