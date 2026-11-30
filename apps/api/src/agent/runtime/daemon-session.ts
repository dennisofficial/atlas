import {
  EPodResizeProbe,
  EWorkspaceStep,
  EWorkspaceStepState,
  type PodResizeOpen,
} from '@dltech/atlas-core'
import { RemoteCalls, type HostTimers } from '@dltech/atlas-host'
import { logFieldsOf, type LogPort } from '@dltech/atlas-observability'

import type {
  DaemonEndpoint,
  SandboxProvider,
  SandboxTarget,
} from '@dltech/atlas-pods/sandbox/sandbox-provider'
import type { PrepareSteps } from './prepare-steps'
import { rewakingConnector } from './rewaking-connector'

export type DaemonSession = {
  calls: RemoteCalls
  endpoint: Promise<DaemonEndpoint>
  wake(): Promise<DaemonEndpoint>
}

export type WakeReport = { endpoint: DaemonEndpoint; wakeMs: number }

export const daemonSessionOf = (args: {
  sessionId: string
  epoch: number
  provider: SandboxProvider
  target: SandboxTarget
  vcpus?: number | undefined
  memoryGb?: number | undefined
  diskGb?: number | undefined
  onWake?: ((report: WakeReport) => Promise<void>) | undefined
  onWakeStarted?: ((wake: Promise<DaemonEndpoint>) => void) | undefined
  onHello?: ((hello: { restart: boolean }) => void) | undefined
  daemonSecret: string
  timers: HostTimers
  signal: AbortSignal
  steps: PrepareSteps
  probeResize?: ((args: { open: PodResizeOpen }) => Promise<EPodResizeProbe>) | undefined
  log?: LogPort | undefined
  pingMs?: number | undefined
}): DaemonSession => {
  let current: DaemonEndpoint | undefined
  const wakeOnce = async (): Promise<DaemonEndpoint> => {
    const startedAt = args.timers.now()
    const endpoint = await args.provider.wake({
      target: args.target,
      signal: args.signal,
      ...(args.vcpus === undefined ? {} : { vcpus: args.vcpus }),
      ...(args.memoryGb === undefined ? {} : { memoryGb: args.memoryGb }),
      ...(args.diskGb === undefined ? {} : { diskGb: args.diskGb }),
    })
    current = endpoint
    await args.onWake?.({ endpoint, wakeMs: Math.max(0, args.timers.now() - startedAt) })
    return endpoint
  }
  let latestWake: Promise<DaemonEndpoint> | undefined
  const wake = (): Promise<DaemonEndpoint> => {
    const started = wakeOnce()
    latestWake = started
    args.onWakeStarted?.(started)
    return started
  }
  args.steps.report({ step: EWorkspaceStep.Sandbox, state: EWorkspaceStepState.Started })
  const endpoint = wake()
  endpoint.then(
    () => args.steps.report({ step: EWorkspaceStep.Sandbox, state: EWorkspaceStepState.Done }),
    (error: unknown) => args.steps.failOpen(error instanceof Error ? error.message : String(error)),
  )
  endpoint.catch((error: unknown) => {
    args.log?.error({
      source: 'runtime.wake',
      message: `sandbox wake for ${args.sessionId} rejected`,
      ...logFieldsOf({ error }),
    })
  })
  const calls = new RemoteCalls({
    sessionId: args.sessionId,
    token: () => current?.token ?? '',
    connector: rewakingConnector({
      sessionId: args.sessionId,
      first: endpoint,
      wake,
      signal: args.signal,
    }),
    started: () => latestWake ?? endpoint,
    timers: args.timers,
    now: () => args.timers.now(),
    onFenced: () => {},
    ...(args.onHello === undefined ? {} : { onReady: args.onHello }),
    ...(args.pingMs === undefined ? {} : { pingMs: args.pingMs }),
    ...(args.log === undefined ? {} : { log: args.log }),
    ...(args.probeResize === undefined ? {} : { probeResize: args.probeResize }),
  })
  calls.open({ epoch: args.epoch })
  return { calls, endpoint, wake }
}
