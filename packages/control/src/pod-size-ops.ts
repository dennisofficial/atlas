import type { ControlTx } from './port'

export const recordPodDesiredIn = async (params: {
  tx: ControlTx
  sessionId: string
  vcpus: number
  memoryGb: number
  diskGb?: number | undefined
}): Promise<number> => {
  const { tx, sessionId } = params
  const session = await tx.lockSession(sessionId)
  if (session === undefined) throw new Error(`unknown session ${sessionId}`)
  const generation = session.podSizeGeneration + 1
  const diskGb = params.diskGb ?? (session.podResizeError === null ? undefined : null)
  await tx.setSessionPodDesired({
    sessionId,
    vcpus: params.vcpus,
    memoryGb: params.memoryGb,
    generation,
    ...(diskGb === undefined ? {} : { diskGb }),
  })
  await tx.announce({ sessionId })
  return generation
}

export const recordPodAppliedIn = async (params: {
  tx: ControlTx
  sessionId: string
  vcpus: number
  memoryGb: number
  generation: number
}): Promise<boolean> => {
  const { tx, ...applied } = params
  const changed = await tx.setSessionPodApplied(applied)
  if (changed) await tx.announce({ sessionId: params.sessionId })
  return changed
}

export const recordPodWaitingIn = async (params: {
  tx: ControlTx
  sessionId: string
  generation: number
  since: string | null
}): Promise<boolean> => {
  const changed = await params.tx.setSessionPodWaiting(params)
  if (changed) await params.tx.announce({ sessionId: params.sessionId })
  return changed
}

export const cancelPodWaitIn = async (params: {
  tx: ControlTx
  sessionId: string
}): Promise<boolean> => {
  const { tx, sessionId } = params
  const session = await tx.lockSession(sessionId)
  if (session === undefined) throw new Error(`unknown session ${sessionId}`)
  if (session.podWaitingSince === null) return false
  const generation = session.podSizeGeneration + 1
  const { podActualVcpus: vcpus, podActualMemoryGb: memoryGb } = session
  await tx.setSessionPodWaitCancelled({ sessionId, generation, vcpus, memoryGb })
  await tx.announce({ sessionId })
  return true
}

export const claimPodWaitIn = async (params: {
  tx: ControlTx
  sessionId: string
  generation: number
  since: string
}): Promise<boolean> => {
  const changed = await params.tx.takeSessionPodWait({
    sessionId: params.sessionId,
    generation: params.generation,
    since: params.since,
  })
  if (changed) await params.tx.announce({ sessionId: params.sessionId })
  return changed
}

export const recordPodDiskIn = async (params: {
  tx: ControlTx
  sessionId: string
  diskGb: number
}): Promise<boolean> => {
  const changed = await params.tx.setSessionPodDisk({
    sessionId: params.sessionId,
    diskGb: params.diskGb,
  })
  if (changed) await params.tx.announce({ sessionId: params.sessionId })
  return changed
}

export const recordPodFailedIn = async (params: {
  tx: ControlTx
  sessionId: string
  generation: number
  error: string
}): Promise<boolean> => {
  const { tx, ...failed } = params
  const changed = await tx.setSessionPodFailed(failed)
  if (changed) await tx.announce({ sessionId: params.sessionId })
  return changed
}
