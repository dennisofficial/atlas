import type { CommandOutputPort, HostBus } from '@dltech/atlas-host'

import type { PgWakeListener } from './pg-wake-listener'
import type { RedisLiveFrames } from './redis-live-frames'

export const createHostBus = (args: {
  wakes: PgWakeListener
  liveFrames: RedisLiveFrames
  commandOutput: CommandOutputPort
}): HostBus => ({
  onWake: (listener) => args.wakes.onWake(listener),
  onResync: (listener) => args.wakes.onResync(listener),
  onCloudChanged: (listener) => args.wakes.onCloudChanged(listener),
  live: (liveArgs) => args.liveFrames.live(liveArgs),
  commandOutput: args.commandOutput,
  panelHold: (hold) => args.liveFrames.hold(hold),
  panelHoldMs: (sessionId) => args.liveFrames.panelHoldMs(sessionId),
  onPanelHold: (listener) => args.liveFrames.onHold(listener),
})
