import {
  EPodOrigin,
  EPodResizeProbe,
  EWorkspaceStep,
  EWorkspaceStepState,
  type ESandboxType,
  type PodResizeOpen,
} from '@dltech/atlas-core'
import { RemoteCalls, type HostTimers, type RemoteHello } from '@dltech/atlas-host'
import { logFieldsOf, type LogPort } from '@dltech/atlas-observability'

import type {
  DaemonEndpoint,
  DaemonHello,
  SandboxProvider,
  SandboxTarget,
} from '@dltech/atlas-pods/sandbox/sandbox-provider'
import { WakeFailedError, type WakeFailureReport } from '@dltech/atlas-pods/sandbox/wake-failure'
import type { PrepareSteps } from './prepare-steps'
import { podOriginOf } from './pod-origin'
import { rewakingConnector } from './rewaking-connector'
import type { WakeStart } from './sandbox-wake-watch'

export type DaemonSession = {
  calls: RemoteCalls
  endpoint: Promise<DaemonEndpoint>
  wake(): Promise<DaemonEndpoint>
  podOrigin(): EPodOrigin
  daemonChecked(): Promise<void>
}

export type WakeReport = { endpoint: DaemonEndpoint; wakeMs: number }

export type WakeFailure = { report: WakeFailureReport; wakeMs: number }

export const daemonSessionOf = (args: {
  sessionId: string
  epoch: number
  provider: SandboxProvider
  target: SandboxTarget
  vcpus?: number | undefined
  memoryGb?: number | undefined
  diskGb?: number | undefined
  sandboxType?: ESandboxType | undefined
  onWake?: ((report: WakeReport) => Promise<void>) | undefined
  onWakeFailed?: ((failure: WakeFailure) => void) | undefined
  onWakeStarted?: ((started: WakeStart) => void) | undefined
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
  let origin = EPodOrigin.Unknown
  let versionDeferred = false
  let daemonSettling: Promise<void> = Promise.resolve()
  let daemonVerdict: Promise<void> = Promise.resolve()
  let recheck = false
  const reportWake = (report: WakeReport): void => {
    if (args.onWake === undefined) return
    const run = async (): Promise<void> => {
      try {
        await args.onWake?.(report)
      } catch (error) {
        args.log?.error({
          source: 'runtime.wake',
          message: `wake bookkeeping for ${args.sessionId} failed`,
          ...logFieldsOf({ error }),
        })
      }
    }
    void run()
  }
  const wakeOnce = async (startedAtMs: number): Promise<DaemonEndpoint> => {
    const endpoint = await args.provider
      .wake({
        target: args.target,
        signal: args.signal,
        ...(args.vcpus === undefined ? {} : { vcpus: args.vcpus }),
        ...(args.memoryGb === undefined ? {} : { memoryGb: args.memoryGb }),
        ...(args.diskGb === undefined ? {} : { diskGb: args.diskGb }),
        ...(args.sandboxType === undefined ? {} : { sandboxType: args.sandboxType }),
      })
      .catch((error: unknown) => {
        if (error instanceof WakeFailedError) {
          args.onWakeFailed?.({
            report: error.report,
            wakeMs: Math.max(0, args.timers.now() - startedAtMs),
          })
        }
        throw error
      })
    current = endpoint
    if (origin !== EPodOrigin.Created) origin = podOriginOf(endpoint.start)
    versionDeferred = endpoint.daemonVersionDeferred === true
    reportWake({ endpoint, wakeMs: Math.max(0, args.timers.now() - startedAtMs) })
    return endpoint
  }
  const verifyDaemon = (hello?: DaemonHello): Promise<void> => {
    const verifying = args.provider.verifyDaemon({
      target: args.target,
      signal: args.signal,
      hello,
    })
    verifying.catch(() => undefined)
    daemonVerdict = verifying
    daemonSettling = verifying.then(
      () => undefined,
      () => undefined,
    )
    return verifying
  }
  const delivered = (verdict: Promise<void>): Promise<void> => {
    verdict.catch(() => {
      recheck = true
    })
    return verdict
  }
  const daemonChecked = (): Promise<void> => {
    if (!recheck) return delivered(daemonVerdict)
    recheck = false
    return delivered(verifyDaemon())
  }
  const verifyAfterConnectFailure = async (): Promise<boolean> => {
    if (!versionDeferred) return false
    versionDeferred = false
    await verifyDaemon()
    return true
  }
  const handleHello = (hello: RemoteHello): void => {
    if (!versionDeferred || hello.version === undefined) return
    versionDeferred = false
    verifyDaemon({
      version: hello.version,
      protocol: hello.protocol,
      minProtocol: hello.minProtocol,
    }).catch((error: unknown) => {
      args.log?.error({
        source: 'runtime.wake',
        message: `daemon version check for ${args.sessionId} failed`,
        ...logFieldsOf({ error }),
      })
      args.steps.failOpen(error instanceof Error ? error.message : String(error))
    })
  }
  let latestWake: Promise<DaemonEndpoint> | undefined
  const wake = (): Promise<DaemonEndpoint> => {
    const startedAtMs = args.timers.now()
    const started = wakeOnce(startedAtMs)
    latestWake = started
    args.onWakeStarted?.({ wake: started, startedAtMs })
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
      daemonSettled: () => daemonSettling,
      recoverConnect: verifyAfterConnectFailure,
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
  calls.onReady(handleHello)
  calls.open({ epoch: args.epoch })
  return {
    calls,
    endpoint,
    wake,
    podOrigin: () => origin,
    daemonChecked,
  }
}
