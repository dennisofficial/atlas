import { ELastWake, type SandboxWakeWatch } from '@dltech/atlas-host'
import type {
  DaemonEndpoint,
  SandboxProvider,
  SandboxTarget,
} from '@dltech/atlas-pods/sandbox/sandbox-provider'

export const SANDBOX_PROVIDER_NAME = 'agent37'

export type WakeTracker = {
  track(wake: Promise<DaemonEndpoint>): void
  lastWake(): ELastWake
}

export const wakeTrackerOf = (): WakeTracker => {
  let latest: { wake: Promise<DaemonEndpoint>; state: ELastWake } | undefined
  return {
    track: (wake) => {
      const entry = { wake, state: ELastWake.Pending }
      latest = entry
      wake.then(
        () => {
          entry.state = ELastWake.Ok
        },
        () => {
          entry.state = ELastWake.Failed
        },
      )
    },
    lastWake: () => latest?.state ?? ELastWake.Pending,
  }
}

export const sandboxWakeWatchOf = (args: {
  provider: SandboxProvider
  target: SandboxTarget
  wakes: WakeTracker
}): SandboxWakeWatch => ({
  provider: SANDBOX_PROVIDER_NAME,
  instanceId: () => args.provider.instanceIdOf({ target: args.target }),
  sleptForMs: () => args.provider.sleepAgeMsOf({ target: args.target }),
  lastWake: () => args.wakes.lastWake(),
})
