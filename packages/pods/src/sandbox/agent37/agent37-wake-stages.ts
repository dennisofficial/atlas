import type { WakeStages } from '../sandbox-provider'

import type { Agent37Client } from './agent37-client'
import type { Agent37RunningReport } from './agent37-lifecycle'
import type { Agent37Resolved } from './agent37-resolve'
import type { WakeProgress } from './agent37-wake'

export const startRetryCountingOf = (args: {
  client: Agent37Client
  progress: WakeProgress
}): { client: Agent37Client; startRetries(): number } => {
  let startRetries = 0
  return {
    client: {
      ...args.client,
      start: async (startArgs) => {
        const before = args.progress.attempts
        try {
          return await args.client.start(startArgs)
        } finally {
          startRetries = args.progress.attempts - before
        }
      },
    },
    startRetries: () => startRetries,
  }
}

export const wakeStagesOf = (args: {
  resolved: Agent37Resolved
  instance: Agent37RunningReport | undefined
  daemonReadyMs: number
  startRetries: number
  retries: number
}): WakeStages => ({
  instanceStartMs: args.instance?.instanceStartMs ?? 0,
  daemonReadyMs: args.daemonReadyMs,
  settleWaitMs: args.instance?.settleWaitMs ?? 0,
  startCallMs: args.instance?.startCallMs ?? 0,
  startRetries: args.startRetries,
  runningWaitMs: args.instance?.runningWaitMs ?? 0,
  retries: args.retries,
  ...(args.instance?.sleptForMs === undefined ? {} : { sleptForMs: args.instance.sleptForMs }),
  ...(args.resolved.createCallMs === undefined ? {} : { createCallMs: args.resolved.createCallMs }),
  ...(args.resolved.createRunningMs === undefined
    ? {}
    : { createRunningMs: args.resolved.createRunningMs }),
})
