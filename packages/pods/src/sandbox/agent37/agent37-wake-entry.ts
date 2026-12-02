import type { DaemonEndpoint, SandboxProvider } from '../sandbox-provider'

import type { Agent37Client } from './agent37-client'
import type { Agent37RetryPolicy } from './agent37-retry'
import {
  agent37AbortedWakeOf,
  agent37WakeClientOf,
  wakeProgressOf,
  type WakeProgress,
} from './agent37-wake'

export type Agent37WakeWithin = {
  signal: AbortSignal
  client: Agent37Client
  progress: WakeProgress
  startedAt: number
}

export const agent37WakeOf = async (args: {
  wakeArgs: Parameters<SandboxProvider['wake']>[0]
  client?: Agent37Client | undefined
  fetch?: typeof fetch | undefined
  retry?: Agent37RetryPolicy | undefined
  deadlineMs: number
  monotonicNow?: (() => number) | undefined
  within: (within: Agent37WakeWithin) => Promise<DaemonEndpoint>
}): Promise<DaemonEndpoint> => {
  const signal = AbortSignal.any([AbortSignal.timeout(args.deadlineMs), args.wakeArgs.signal])
  const progress = wakeProgressOf()
  const now = args.monotonicNow ?? (() => performance.now())
  const startedAt = now()
  const client =
    args.client ??
    agent37WakeClientOf({
      apiKey: args.wakeArgs.target.credentials.apiKey,
      signal,
      progress,
      fetch: args.fetch,
      retry: args.retry,
    })
  const waking = args.within({ signal, client, progress, startedAt })
  waking.catch(() => undefined)
  return Promise.race([
    waking,
    agent37AbortedWakeOf({
      signal,
      caller: args.wakeArgs.signal,
      progress,
      elapsedMs: () => now() - startedAt,
    }),
  ])
}
