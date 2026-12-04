import type { Agent37Client } from './agent37-client'
import type { Agent37DaemonBundle } from './agent37-daemon'
import type { Agent37Env, Agent37InstanceIds } from './agent37-instances'
import type { Agent37RetryPolicy } from './agent37-retry'

export type Agent37SandboxProviderArgs = {
  env: Agent37Env
  daemonBundle: Agent37DaemonBundle
  daemonBundleUrl: string
  daemonSecret: string
  instances: Agent37InstanceIds
  client?: Agent37Client | undefined
  fetch?: typeof fetch | undefined
  retry?: Agent37RetryPolicy | undefined
  daemonDeadlineMs?: number | undefined
  monotonicNow?: (() => number) | undefined
  log?: ((line: string) => void) | undefined
}
