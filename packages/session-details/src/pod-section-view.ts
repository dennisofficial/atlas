import { EPodPowerPhase, podBusyFactsOf, podResizeBusyOf, type PodBusy } from '@dltech/atlas-core'
import type { SessionStatusOutput } from '@dltech/atlas-protocol'

import { podChipStatusOf } from './pod-chip-status'
import type { PodDeclaredState } from './pod-power'
import { podStartFailedBodyOf } from './pod-presentation'
import { EPodState } from './pod-state'
import type { PodShape, UnavailablePodShape } from './pod-shapes'
import type { SessionViewModel } from './session-view-model'

export const DEFAULT_POD_SHAPE: PodShape = { vcpus: 2, memoryGb: 4 }

export type PodSectionView = {
  state: EPodState
  shape: PodShape
  shapes: readonly PodShape[]
  unavailable: readonly UnavailablePodShape[]
  diskGb?: number
  pendingDiskGb?: number
  pendingShape?: PodShape
  retryShape?: PodShape
  resizeWaiting?: true
  resizeError?: string | undefined
  powerPhase?: EPodPowerPhase
  powerError?: string
  powerFailure?: string
  startHint?: string | undefined
}

export const podBusyOfView = (args: {
  view: Pick<SessionViewModel, 'shells' | 'previews'>
  status:
    | {
        state: SessionStatusOutput['state']
        reason?: string | undefined
        setupRunning?: boolean | undefined
      }
    | undefined
}): PodBusy =>
  podResizeBusyOf(
    podBusyFactsOf({
      state: args.status?.state,
      toolName: args.status?.reason,
      setupRunning: args.status?.setupRunning === true,
      shellsRunning: args.view.shells.running,
      servicesRunning: args.view.previews.length,
    }),
  )

export const declaredPodStateOf = (state: EPodState | undefined): PodDeclaredState => {
  if (state === EPodState.Running) return 'running'
  if (state === EPodState.Parked || state === EPodState.Stopped) return 'sleeping'
  return undefined
}

const podShapeOfView = (pod: SessionStatusOutput['pod']): PodShape | undefined => {
  const actual = pod?.shape
  if (actual === undefined) return undefined
  if (actual.memoryGb !== null) return { vcpus: actual.vcpus, memoryGb: actual.memoryGb }
  const desired = pod?.desiredShape
  if (desired !== undefined && desired.vcpus === actual.vcpus) return desired
  return (pod?.sizing?.offered ?? []).find((offered) => offered.vcpus === actual.vcpus)
}

const powerStateOf = (phase: EPodPowerPhase | undefined): EPodState | undefined => {
  if (phase === EPodPowerPhase.Asleep) return EPodState.Parked
  if (phase === EPodPowerPhase.Starting) return EPodState.Starting
  return undefined
}

export const podSectionViewOf = (args: {
  pod: SessionStatusOutput['pod']
  live: boolean
  sandbox?: SessionStatusOutput['sandbox']
  startHint?: string | undefined
}): PodSectionView => {
  const { pod, live, sandbox } = args
  const power = pod?.power
  const status = podChipStatusOf({ pod: pod ?? { phase: 'steady' }, live, sandbox })
  const startFailed = power?.phase === EPodPowerPhase.Failed && sandbox?.reason !== undefined
  const state = startFailed
    ? EPodState.Failed
    : (powerStateOf(power?.phase) ?? status?.state ?? (live ? EPodState.Running : EPodState.Parked))
  const offered = pod?.sizing?.offered ?? [DEFAULT_POD_SHAPE]
  const shape = podShapeOfView(pod) ?? pod?.desiredShape ?? offered[0] ?? DEFAULT_POD_SHAPE
  const failed = pod?.phase === 'failed'
  const inFlight = pod?.phase !== 'steady' && !failed
  const pendingShape = inFlight ? pod?.desiredShape : undefined
  const retryShape = failed ? pod?.desiredShape : undefined
  return {
    state,
    shape,
    shapes: offered,
    unavailable: pod?.sizing?.unavailable ?? [],
    ...(pod?.diskGb === undefined ? {} : { diskGb: pod.diskGb }),
    ...(pod?.diskGb === undefined || !inFlight ? {} : { pendingDiskGb: pod.diskGb }),
    ...(pendingShape === undefined ? {} : { pendingShape }),
    ...(retryShape === undefined ? {} : { retryShape }),
    ...(pod?.phase === 'waiting' ? { resizeWaiting: true as const } : {}),
    ...(pod?.error === undefined ? {} : { resizeError: pod.error }),
    ...(power === undefined ? {} : { powerPhase: power.phase }),
    ...(power?.error === undefined ? {} : { powerError: power.error }),
    ...(startFailed && sandbox?.reason !== undefined
      ? { powerFailure: podStartFailedBodyOf(sandbox.reason) }
      : {}),
    ...(args.startHint === undefined ? {} : { startHint: args.startHint }),
  }
}
