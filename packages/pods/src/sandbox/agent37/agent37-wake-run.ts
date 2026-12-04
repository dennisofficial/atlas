import { SandboxUnavailableError } from '@dltech/atlas-host'

import type { DaemonEndpoint, SandboxTarget } from '../sandbox-provider'
import { EPodStart } from '../sandbox-provider'
import { EWakeStage, WakeFailedError } from '../wake-failure'
import type { Agent37Client } from './agent37-client'
import { agent37SeededEndpointOf } from './agent37-endpoint'
import { agent37DaemonToken } from './agent37-instances'
import {
  agent37StartOf,
  readyAgent37Instance,
  type Agent37RunningReport,
} from './agent37-lifecycle'
import type { Agent37SandboxProviderArgs } from './agent37-provider-args'
import { seedFailedStartOf } from './agent37-provider-failure'
import { resolveAgent37Instance } from './agent37-resolve'
import {
  agent37AbortedWakeOf,
  agent37WakeClientOf,
  wakeErrorOf,
  wakeProgressOf,
  type WakeProgress,
} from './agent37-wake'
import { startRetryCountingOf, wakeStagesOf } from './agent37-wake-stages'

export type Agent37WakeRequest = {
  provider: Agent37SandboxProviderArgs
  wakeDeadlineMs: number
  target: SandboxTarget
  signal: AbortSignal
  vcpus?: number | undefined
  memoryGb?: number | undefined
  diskGb?: number | undefined
  ensureDaemon(args: {
    target: SandboxTarget
    client: Agent37Client
    instanceId: string
    signal: AbortSignal
  }): Promise<boolean>
}

export const wakeAgent37Pod = async (args: Agent37WakeRequest): Promise<DaemonEndpoint> => {
  const provider = args.provider
  const signal = AbortSignal.any([AbortSignal.timeout(args.wakeDeadlineMs), args.signal])
  const progress = wakeProgressOf()
  const now = provider.monotonicNow ?? (() => performance.now())
  const startedAt = now()
  const startedAtWallMs = Date.now()
  const client =
    provider.client ??
    agent37WakeClientOf({
      apiKey: args.target.credentials.apiKey,
      signal,
      progress,
      fetch: provider.fetch,
      retry: provider.retry,
    })
  const waking = wakeWithin({
    ...args,
    signal,
    client,
    progress,
    startedAt,
    startedAtWallMs,
  })
  waking.catch(() => undefined)
  return Promise.race([
    waking,
    agent37AbortedWakeOf({
      signal,
      caller: args.signal,
      progress,
      elapsedMs: () => now() - startedAt,
    }),
  ])
}

const wakeWithin = async (
  args: Agent37WakeRequest & {
    signal: AbortSignal
    client: Agent37Client
    progress: WakeProgress
    startedAt: number
    startedAtWallMs: number
  },
): Promise<DaemonEndpoint> => {
  const provider = args.provider
  const sessionId = args.target.sandboxSessionId
  const { progress } = args
  const now = provider.monotonicNow ?? (() => performance.now())
  const counting = startRetryCountingOf({ client: args.client, progress })
  const { client } = counting
  try {
    const resolved = await resolveAgent37Instance({
      target: args.target,
      client,
      env: provider.env,
      instances: provider.instances,
      daemonBundleUrl: provider.daemonBundleUrl,
      token: ({ podSessionId }) =>
        agent37DaemonToken({ secret: provider.daemonSecret, podSessionId }),
      budgetMs: args.wakeDeadlineMs,
      signal: args.signal,
      monotonicNow: now,
      log: provider.log,
      ...(args.vcpus === undefined ? {} : { vcpus: args.vcpus }),
      ...(args.memoryGb === undefined ? {} : { memoryGb: args.memoryGb }),
      ...(args.diskGb === undefined ? {} : { diskGb: args.diskGb }),
    })
    progress.instanceId = resolved.instanceId
    progress.stage = EWakeStage.Instance
    let running: Agent37RunningReport | undefined
    let runningAt = now()
    const ready = await readyAgent37Instance({
      client,
      id: resolved.instanceId,
      budgetMs: args.wakeDeadlineMs,
      signal: args.signal,
      monotonicNow: now,
      wakeStartedAtMs: args.startedAtWallMs,
      onRunning: (report) => {
        running = report
        runningAt = now()
      },
      log: provider.log,
    })
    progress.stage = EWakeStage.Daemon
    const daemonVersionDeferred =
      !resolved.created && (ready === EPodStart.Woke || ready === EPodStart.Running)
    const repairedLater = daemonVersionDeferred
      ? false
      : await args.ensureDaemon({
          target: args.target,
          client,
          instanceId: resolved.instanceId,
          signal: args.signal,
        })
    const daemonReadyMs = daemonVersionDeferred ? 0 : Math.max(0, now() - runningAt)
    const read =
      running === undefined || ready === EPodStart.Repaired || repairedLater
        ? {
            instance: await client.get({ id: resolved.instanceId }),
            readAt: new Date().toISOString(),
          }
        : running
    progress.stage = EWakeStage.Endpoint
    const { instance, readAt } = read
    const endpoint = await agent37SeededEndpointOf({
      client,
      instances: provider.instances,
      podSessionId: sessionId,
      resolved,
      token: agent37DaemonToken({ secret: provider.daemonSecret, podSessionId: sessionId }),
      start: agent37StartOf({ created: resolved.created, ready, repairedLater }),
      instance,
      readAt,
    })
    return {
      ...endpoint,
      stages: wakeStagesOf({
        resolved,
        instance: running,
        daemonReadyMs,
        startRetries: counting.startRetries(),
        retries: progress.attempts,
      }),
      ...(daemonVersionDeferred ? { daemonVersionDeferred } : {}),
    }
  } catch (error) {
    if (error instanceof WakeFailedError)
      await seedFailedStartOf({
        instances: provider.instances,
        podSessionId: sessionId,
        report: error.report,
      })
    if (error instanceof SandboxUnavailableError) throw error
    throw wakeErrorOf({
      error,
      sessionId,
      progress,
      elapsedMs: now() - args.startedAt,
      aborted: args.signal.aborted,
    })
  }
}
