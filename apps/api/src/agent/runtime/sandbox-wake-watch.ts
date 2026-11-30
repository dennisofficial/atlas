import type { SandboxWakeWatch } from '@dltech/atlas-host'
import type {
  DaemonEndpoint,
  SandboxProvider,
  SandboxTarget,
} from '@dltech/atlas-pods/sandbox/sandbox-provider'

export const sandboxWakeWatchOf = (args: {
  providerName: string
  provider: SandboxProvider
  target: SandboxTarget
  endpoint: Promise<DaemonEndpoint>
}): SandboxWakeWatch => {
  let inFlight = true
  const settled = args.endpoint.then(
    () => undefined,
    () => undefined,
  )
  void settled.then(() => {
    inFlight = false
  })
  return {
    provider: args.providerName,
    instanceId: () => args.provider.instanceIdOf({ target: args.target }),
    inFlight: () => inFlight,
    settled,
  }
}
