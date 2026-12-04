import { EPodPowerPhase } from '@dltech/atlas-core'
import type { SessionStatusOutput } from '@dltech/atlas-protocol'

const PARKED: ReadonlySet<EPodPowerPhase> = new Set([
  EPodPowerPhase.Asleep,
  EPodPowerPhase.Stopping,
  EPodPowerPhase.Failed,
])

export const isPodParked = (status: SessionStatusOutput | undefined): boolean => {
  const phase = status?.pod?.power?.phase
  return phase !== undefined && PARKED.has(phase)
}

export const podAttached = (status: SessionStatusOutput | undefined): boolean =>
  !isPodParked(status)

export const podReady = (status: SessionStatusOutput | undefined): boolean => {
  if (!podAttached(status) || status === undefined) return false
  const { holderHostId, live } = status.lease
  return holderHostId !== null && live
}
