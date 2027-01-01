import { awaitMacReturn } from './await-return'
import { EMacRoute, type MacRoute, type MacRouteArgs } from './port'
import { preferredDevice } from './preferred-device'
import type { MacLinkRelay } from './relay'

const readyOn = (deviceId: string, moved = false): MacRoute => ({
  kind: EMacRoute.Ready,
  deviceId,
  moved,
})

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
  const pinned = await relay.pinned({ userId, sessionId })
  const isBack = async (): Promise<boolean> => {
    const devices = await relay.devices(userId)
    if (pinned === undefined) return devices.length > 0
    return devices.some((device) => device.deviceId === pinned)
  }
  await awaitMacReturn({
    ...wait,
    userId,
    deviceId: pinned,
    isBack,
    relay,
    timers,
    handleError,
  }).catch(handleError)

  const devices = await relay.devices(userId)
  if (pinned !== undefined && devices.some((device) => device.deviceId === pinned))
    return readyOn(pinned)
  const fallback = preferredDevice(devices)
  if (fallback === undefined) return { kind: EMacRoute.Offline }
  if (pinned === undefined) return readyOn(fallback.deviceId)
  return mayMove ? readyOn(fallback.deviceId, true) : { kind: EMacRoute.Elsewhere }
}
