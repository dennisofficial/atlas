import type { ControlSessionRow } from '../../port'
import { sessionRowOf, type SessionRow, type State } from './memory-state'

export const readSessionIn = (params: {
  state: State
  sessionId: string
}): ControlSessionRow | undefined => {
  const row = params.state.sessions.get(params.sessionId)
  return row === undefined ? undefined : sessionRowOf(row)
}

export const readNestedChildrenIn = (params: {
  state: State
  sessionId: string
}): ControlSessionRow[] =>
  [...params.state.sessions.values()]
    .filter((row) => row.spawnedBySessionId === params.sessionId && row.nested)
    .map(sessionRowOf)

export const setSandboxInstanceIdIn = (params: {
  state: State
  sessionId: string
  sandboxInstanceId: string | null
}): boolean => {
  const row = params.state.sessions.get(params.sessionId)
  if (row === undefined) return false
  row.sandboxInstanceId = params.sandboxInstanceId
  return true
}

export const setSandboxStatusIn = (params: {
  state: State
  sandboxInstanceId: string
  status: string
  reason?: string | undefined
  at: string
}): string | null => {
  const row = [...params.state.sessions.values()].find(
    (session) => session.sandboxInstanceId === params.sandboxInstanceId,
  )
  if (row === undefined) return null
  if (row.sandboxStatusAt !== null && Date.parse(row.sandboxStatusAt) >= Date.parse(params.at)) {
    return null
  }
  row.sandboxStatus = params.status
  row.sandboxStatusAt = params.at
  row.sandboxStatusReason = params.reason ?? null
  return row.sessionId
}

export const clearSandboxStatusReasonIn = (params: {
  state: State
  sessionId: string
}): boolean => {
  const row = params.state.sessions.get(params.sessionId)
  if (row === undefined) return false
  if (row.sandboxStatusReason === null) return false
  row.sandboxStatusReason = null
  return true
}

export const setSessionPodDesiredIn = (params: {
  state: State
  sessionId: string
  vcpus: number
  memoryGb: number
  diskGb?: number | null | undefined
  generation: number
}): boolean => {
  const row = params.state.sessions.get(params.sessionId)
  if (row === undefined) return false
  row.podDesiredVcpus = params.vcpus
  row.podDesiredMemoryGb = params.memoryGb
  if (params.diskGb !== undefined) row.podDesiredDiskGb = params.diskGb
  row.podSizeGeneration = params.generation
  row.podResizeError = null
  row.podWaitingSince = null
  return true
}

export const setSessionPodAppliedIn = (params: {
  state: State
  sessionId: string
  vcpus: number
  memoryGb: number
  generation: number
}): boolean => {
  const row = params.state.sessions.get(params.sessionId)
  if (row === undefined || row.podSizeGeneration !== params.generation) return false
  row.podActualVcpus = params.vcpus
  row.podActualMemoryGb = params.memoryGb
  row.podAppliedGeneration = params.generation
  row.podResizeError = null
  row.podWaitingSince = null
  return true
}

export const setSessionPodDiskIn = (params: {
  state: State
  sessionId: string
  diskGb: number
}): boolean => {
  const row = params.state.sessions.get(params.sessionId)
  if (row === undefined) return false
  row.podDesiredDiskGb = params.diskGb
  return true
}

export const setSessionPodFailedIn = (params: {
  state: State
  sessionId: string
  generation: number
  error: string
}): boolean => {
  const row = params.state.sessions.get(params.sessionId)
  if (row === undefined || row.podSizeGeneration !== params.generation) return false
  row.podResizeError = params.error
  row.podWaitingSince = null
  return true
}

export const setSessionPodWaitingIn = (params: {
  state: State
  sessionId: string
  generation: number
  since: string | null
}): boolean => {
  const row = params.state.sessions.get(params.sessionId)
  if (row === undefined || row.podSizeGeneration !== params.generation) return false
  row.podWaitingSince = params.since
  return true
}

export const takeSessionPodWaitIn = (params: {
  state: State
  sessionId: string
  generation: number
  since: string
}): boolean => {
  const row = params.state.sessions.get(params.sessionId)
  if (row === undefined || row.podSizeGeneration !== params.generation) return false
  if (row.podWaitingSince === null) return false
  if (Date.parse(row.podWaitingSince) !== Date.parse(params.since)) return false
  row.podWaitingSince = null
  return true
}

export const setSessionPodWaitCancelledIn = (params: {
  state: State
  sessionId: string
  generation: number
  vcpus: number | null
  memoryGb: number | null
}): boolean => {
  const row = params.state.sessions.get(params.sessionId)
  if (row === undefined) return false
  row.podDesiredVcpus = params.vcpus
  row.podDesiredMemoryGb = params.memoryGb
  row.podDesiredDiskGb = null
  row.podSizeGeneration = params.generation
  row.podAppliedGeneration = params.generation
  row.podResizeError = null
  row.podWaitingSince = null
  return true
}

export const podNeedsRecreation = (params: { row: SessionRow; state: State }): boolean => {
  const { row, state } = params
  if (row.archivedAt === null) return false
  const podGone =
    row.sandboxInstanceId === null ||
    row.sandboxStatus === 'deleting' ||
    row.sandboxStatus === 'deleted'
  if (!podGone) return false
  const pod = row.podSessionId ?? row.sessionId
  return [...state.sessions.values()].every(
    (peer) =>
      peer.sessionId === row.sessionId ||
      (peer.podSessionId ?? peer.sessionId) !== pod ||
      peer.deletedAt !== null ||
      (peer.archivedAt !== null && peer.sandboxInstanceId === null),
  )
}

export const setSessionArchivedIn = (params: {
  state: State
  sessionId: string
  archivedAt: string | null
}): boolean => {
  const row = params.state.sessions.get(params.sessionId)
  if (row === undefined) return false
  if (params.archivedAt !== null) {
    row.archivedAt = params.archivedAt
    return true
  }
  if (podNeedsRecreation({ row, state: params.state })) {
    row.sandboxInstanceId = null
    row.sandboxStatus = null
    row.sandboxStatusAt = null
    row.sandboxStatusReason = null
    row.podParkedAt = null
    row.podParkError = null
    params.state.contextRestorePending.set(params.sessionId, new Date().toISOString())
  }
  row.archivedAt = null
  row.deletedAt = null
  return true
}

export const setSessionReadSeqIn = (params: {
  state: State
  sessionId: string
  seq: number
}): number | undefined => {
  const row = params.state.sessions.get(params.sessionId)
  if (row === undefined || row.deletedAt !== null) return undefined
  row.readSeq = Math.max(row.readSeq ?? -1, params.seq)
  return row.readSeq
}

export const setSessionTitleIfUntitledIn = (params: {
  state: State
  sessionId: string
  title: string
  fromInboxId: number | null
}): boolean => {
  const row = params.state.sessions.get(params.sessionId)
  if (row === undefined || row.title !== null) return false
  row.title = params.title
  row.titledFromInboxId = params.fromInboxId
  return true
}

export const setSessionTitleIn = (params: {
  state: State
  sessionId: string
  title: string
}): boolean => {
  const row = params.state.sessions.get(params.sessionId)
  if (row === undefined) return false
  row.title = params.title
  row.titledFromInboxId = null
  return true
}

export const clearTitleFromIn = (params: {
  state: State
  sessionId: string
  inboxId: number
}): boolean => {
  const row = params.state.sessions.get(params.sessionId)
  if (row === undefined || row.titledFromInboxId !== params.inboxId) return false
  row.title = null
  row.titledFromInboxId = null
  return true
}

export const listSessionsIn = (params: {
  state: State
  userId: string
  projectId?: string | undefined
  limit: number
}): ControlSessionRow[] =>
  [...params.state.sessions.values()]
    .filter((row) => row.userId === params.userId)
    .filter((row) => row.deletedAt === null)
    .filter((row) => params.projectId === undefined || row.projectId === params.projectId)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, params.limit)
    .map(sessionRowOf)

export const createSessionIn = (params: {
  state: State
  sessionId: string
  userId: string
  projectId: string | null
  title?: string | undefined
  mainThreadId: string
  modelRef: string
  modelEffort: string
  modelFast: boolean
  credentialSource: string
  sandboxInstanceId: string | null
  spawnedBySessionId?: string | undefined
  nested?: boolean | undefined
  podSessionId?: string | undefined
  routineId?: string | undefined
  at: string
}): void => {
  const { state } = params
  if (state.sessions.has(params.sessionId)) throw new Error('session exists')
  state.sessions.set(params.sessionId, {
    sessionId: params.sessionId,
    userId: params.userId,
    projectId: params.projectId,
    title: params.title ?? null,
    mainThreadId: params.mainThreadId,
    createdAt: params.at,
    archivedAt: null,
    deletedAt: null,
    readSeq: null,
    nextInboxId: 1,
    titledFromInboxId: null,
    modelRef: params.modelRef,
    modelEffort: params.modelEffort,
    modelFast: params.modelFast,
    credentialSource: params.credentialSource,
    sandboxInstanceId: params.sandboxInstanceId,
    sandboxStatus: null,
    sandboxStatusAt: null,
    sandboxStatusReason: null,
    spawnedBySessionId: params.spawnedBySessionId ?? null,
    nested: params.nested ?? true,
    podSessionId: params.podSessionId ?? null,
    podDesiredVcpus: null,
    podDesiredMemoryGb: null,
    podDesiredDiskGb: null,
    podSizeGeneration: 0,
    podActualVcpus: null,
    podActualMemoryGb: null,
    podAppliedGeneration: null,
    podResizeError: null,
    podWaitingSince: null,
    podParkedAt: null,
    podParkError: null,
    routineId: params.routineId ?? null,
  })
  state.leases.set(params.sessionId, {
    sessionId: params.sessionId,
    epoch: 0,
    holderHostId: null,
    wantsHolder: false,
    attempts: 0,
    retryAfter: null,
    holdUntil: null,
  })
}
