import { logFieldsOf, type LogPort } from '@dltech/atlas-observability'
import type {
  DaemonEndpoint,
  SandboxProvider,
  SandboxTarget,
} from '@dltech/atlas-pods/sandbox/sandbox-provider'
import { recordSandboxRunOpen } from '@dltech/atlas-pods/sandbox/sandbox-runs'

import type { WakeReport } from './daemon-session'
import type { podLifecycleCaptureOf } from './pod-analytics'

export type PodSizingStore = {
  recordPodApplied(args: {
    sessionId: string
    vcpus: number
    memoryGb: number
    generation: number
  }): Promise<boolean>
  recordPodDisk(args: { sessionId: string; diskGb: number }): Promise<boolean>
  readSession(args: { sessionId: string }): Promise<
    | {
        podDesiredVcpus: number | null
        podDesiredMemoryGb: number | null
        podDesiredDiskGb: number | null
        podSizeGeneration: number
      }
    | undefined
  >
}

export const wakeBookkeepingOf = (args: {
  lifecycle: ReturnType<typeof podLifecycleCaptureOf>
  podSizing: PodSizingStore | undefined
  sessionId: string
  sandboxSessionId: string
  provider: SandboxProvider
  target: SandboxTarget
  desiredVcpus: number | undefined
  desiredDiskGb: number | undefined
  log: LogPort | undefined
}): ((report: WakeReport) => Promise<void>) => {
  const { lifecycle, podSizing, sessionId, sandboxSessionId, provider, target, log } = args
  const { desiredVcpus, desiredDiskGb } = args
  const recordApplied = async (endpoint: DaemonEndpoint): Promise<void> => {
    const { vcpus, memoryGb } = endpoint
    if (podSizing === undefined || vcpus === undefined || memoryGb === undefined) return
    try {
      const pod = await podSizing.readSession({ sessionId: sandboxSessionId })
      if (pod === undefined || pod === null) return
      const neverResized = pod.podDesiredVcpus === null
      const diskReached =
        pod.podDesiredDiskGb === null ||
        (endpoint.diskGb !== undefined && endpoint.diskGb >= pod.podDesiredDiskGb)
      const reachedDesired =
        pod.podDesiredVcpus === vcpus && pod.podDesiredMemoryGb === memoryGb && diskReached
      if (!neverResized && !reachedDesired) return
      await podSizing.recordPodApplied({
        sessionId: sandboxSessionId,
        vcpus,
        memoryGb,
        generation: pod.podSizeGeneration,
      })
    } catch (error) {
      log?.warn({
        source: 'runtime.wake',
        message: `recording the applied pod size for ${sessionId} failed`,
        ...logFieldsOf({ error }),
      })
    }
  }
  const recordDisk = async (endpoint: DaemonEndpoint): Promise<void> => {
    if (podSizing === undefined) return
    const diskGb = endpoint.diskGb ?? desiredDiskGb
    if (diskGb === undefined) return
    try {
      const pod = await podSizing.readSession({ sessionId: sandboxSessionId })
      if (pod === undefined || pod === null || pod.podDesiredDiskGb !== null) return
      await podSizing.recordPodDisk({ sessionId: sandboxSessionId, diskGb })
    } catch (error) {
      log?.warn({
        source: 'runtime.wake',
        message: `recording the pod disk for ${sessionId} failed`,
        ...logFieldsOf({ error }),
      })
    }
  }
  const recordRun = async (endpoint: DaemonEndpoint): Promise<void> => {
    const vcpus = endpoint.vcpus ?? desiredVcpus
    if (vcpus === undefined) return
    await recordSandboxRunOpen({
      sessionId: sandboxSessionId,
      vcpus,
      sandbox: provider,
      target,
      ...(endpoint.memoryGb === undefined ? {} : { memoryGb: endpoint.memoryGb }),
      ...(endpoint.diskGb === undefined ? {} : { diskGb: endpoint.diskGb }),
    })
  }
  const onWake = async (report: WakeReport): Promise<void> => {
    const { endpoint, wakeMs } = report
    lifecycle.woke({ start: endpoint.start, wakeMs, stages: endpoint.stages })
    await recordDisk(endpoint)
    await recordApplied(endpoint)
    await recordRun(endpoint)
  }
  return onWake
}
