import type { MacDevice } from './device-store'

const latestOf = (
  devices: readonly MacDevice[],
  timeOf: (device: MacDevice) => number,
): MacDevice | undefined =>
  devices.reduce<MacDevice | undefined>(
    (latest, device) => (latest === undefined || timeOf(device) > timeOf(latest) ? device : latest),
    undefined,
  )

export const preferredDevice = (devices: readonly MacDevice[]): MacDevice | undefined =>
  latestOf(
    devices.filter((device) => device.activeAt !== undefined),
    (device) => device.activeAt ?? 0,
  ) ?? latestOf(devices, (device) => device.connectedAt)
