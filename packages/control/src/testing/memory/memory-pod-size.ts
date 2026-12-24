import type { State } from './memory-state'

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
