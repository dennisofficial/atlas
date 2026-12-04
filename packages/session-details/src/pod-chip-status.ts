import { EPodPowerPhase } from '@dltech/atlas-core'
import type { SessionStatusOutput } from '@dltech/atlas-protocol'

import { EPodState, type PodChipStatus } from './pod-state'

export type SessionPodChipArgs = {
  pod: SessionStatusOutput['pod']
  live: boolean
  sandbox?: SessionStatusOutput['sandbox']
}

type DeclaredState = { state: EPodState; label?: string }

const declaredStateOf = (phase: EPodPowerPhase): DeclaredState => {
  switch (phase) {
    case EPodPowerPhase.Starting:
      return { state: EPodState.Starting }
    case EPodPowerPhase.Running:
      return { state: EPodState.Running }
    case EPodPowerPhase.Stopping:
      return { state: EPodState.Stopped, label: 'Stopping' }
    case EPodPowerPhase.Asleep:
      return { state: EPodState.Parked, label: 'Sleeping' }
    case EPodPowerPhase.Failed:
      return { state: EPodState.Failed }
    case EPodPowerPhase.Unknown:
      return { state: EPodState.Unknown }
  }
}

const leaseStateOf = (live: boolean): EPodState => (live ? EPodState.Running : EPodState.Parked)

const failureTextOf = (args: SessionPodChipArgs): string | undefined =>
  args.pod?.power?.phase === EPodPowerPhase.Failed ? args.sandbox?.reason : undefined

export const podChipStatusOf = (args: SessionPodChipArgs): PodChipStatus | null => {
  const { pod, live } = args
  if (pod === undefined) return null
  const phase = pod.power?.phase
  const declared = phase === undefined ? undefined : declaredStateOf(phase)
  const vcpus = pod.actualVcpus ?? pod.desiredVcpus
  const pending = pod.phase === 'steady' ? undefined : pod.desiredVcpus
  const reason = failureTextOf(args)
  return {
    state: declared?.state ?? leaseStateOf(live),
    ...(declared?.label === undefined ? {} : { label: declared.label }),
    ...(reason === undefined ? {} : { reason }),
    ...(vcpus === undefined ? {} : { vcpus }),
    ...(pending === undefined ? {} : { pendingVcpus: pending }),
    phase: pod.phase,
    ...(pod.error === undefined ? {} : { resizeError: pod.error }),
  }
}
