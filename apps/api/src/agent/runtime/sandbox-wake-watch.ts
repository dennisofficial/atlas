import { ELastWake, type SandboxWakeWatch } from '@dltech/atlas-host'
import type {
  DaemonEndpoint,
  SandboxProvider,
  SandboxTarget,
} from '@dltech/atlas-pods/sandbox/sandbox-provider'

export const SANDBOX_PROVIDER_NAME = 'agent37'

export type WakeStart = { wake: Promise<DaemonEndpoint>; startedAtMs: number }

export type WakeTracker = {
  track(started: WakeStart): void
  lastWake(): ELastWake
  wakeStartedAtMs(): number | undefined
}

type WakeEntry = WakeStart & { state: ELastWake }

export const wakeTrackerOf = (): WakeTracker => {
  let latest: WakeEntry | undefined
  return {
    track: (started) => {
      const entry: WakeEntry = { ...started, state: ELastWake.Pending }
      latest = entry
      started.wake.then(
        () => {
          entry.state = ELastWake.Ok
        },
        () => {
          entry.state = ELastWake.Failed
        },
      )
    },
    lastWake: () => latest?.state ?? ELastWake.Pending,
    wakeStartedAtMs: () => latest?.startedAtMs,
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
  wakeStartedAtMs: () => args.wakes.wakeStartedAtMs(),
})
