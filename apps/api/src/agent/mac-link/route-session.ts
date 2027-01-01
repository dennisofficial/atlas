import { awaitMacReturn } from './await-return'
import { EMacRoute, type MacRoute, type MacRouteArgs } from './port'
import { preferredDevice } from './preferred-device'
import type { MacLinkRelay } from './relay'

export const routeSession = async ({
  userId,
  sessionId,
  wait,
  mayMove,
  relay,
  timers,
  handleError,
}: MacRouteArgs & {
  relay: MacLinkRelay
  timers: Pick<typeof globalThis, 'setTimeout' | 'clearTimeout'>
  handleError: (error: unknown) => void
}): Promise<MacRoute> => {
  const of = { userId, sessionId }
  const first = await relay.binding(of)
  const isBack = async (): Promise<boolean> => {
    const current = await relay.binding(of)
    const devices = await relay.devices(userId)
    if (current === undefined) return devices.length > 0
    return devices.some((device) => device.deviceId === current.deviceId)
  }
  await awaitMacReturn({
    ...wait,
    userId,
    deviceId: first?.deviceId,
    isBack,
    relay,
    timers,
    handleError,
  }).catch(handleError)

  const seen = await relay.binding(of)
  const devices = await relay.devices(userId)
  const readyOn = (deviceId: string, moved = false): MacRoute => ({
    kind: EMacRoute.Ready,
    deviceId,
    moved,
    seen,
  })
  if (seen !== undefined && devices.some((device) => device.deviceId === seen.deviceId))
    return readyOn(seen.deviceId)
  const fallback = preferredDevice(devices)
  if (fallback === undefined) return { kind: EMacRoute.Offline }
  if (seen === undefined) return readyOn(fallback.deviceId)
  return mayMove ? readyOn(fallback.deviceId, true) : { kind: EMacRoute.Elsewhere }
}
