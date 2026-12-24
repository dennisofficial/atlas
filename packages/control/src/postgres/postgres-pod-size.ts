import type { Tx } from '@dltech/atlas-db'

export const setSessionPodDesiredIn = async (params: {
  tx: Tx
  sessionId: string
  vcpus: number
  memoryGb: number
  diskGb?: number | null | undefined
  generation: number
}): Promise<boolean> => {
  const changed = await params.tx.orm.public.Session.where({
    id: params.sessionId,
  }).updateAndCount({
    podDesiredVcpus: params.vcpus,
    podDesiredMemoryGb: params.memoryGb,
    ...(params.diskGb === undefined ? {} : { podDesiredDiskGb: params.diskGb }),
    podSizeGeneration: params.generation,
    podResizeError: null,
    podWaitingSince: null,
  })
  return changed === 1
}

export const setSessionPodAppliedIn = async (params: {
  tx: Tx
  sessionId: string
  vcpus: number
  memoryGb: number
  generation: number
}): Promise<boolean> => {
  const changed = await params.tx.orm.public.Session.where({
    id: params.sessionId,
    podSizeGeneration: params.generation,
  }).updateAndCount({
    podActualVcpus: params.vcpus,
    podActualMemoryGb: params.memoryGb,
    podAppliedGeneration: params.generation,
    podResizeError: null,
    podWaitingSince: null,
  })
  return changed === 1
}

export const setSessionPodDiskIn = async (params: {
  tx: Tx
  sessionId: string
  diskGb: number
}): Promise<boolean> => {
  const changed = await params.tx.orm.public.Session.where({
    id: params.sessionId,
  }).updateAndCount({ podDesiredDiskGb: params.diskGb })
  return changed === 1
}

export const setSessionPodFailedIn = async (params: {
  tx: Tx
  sessionId: string
  generation: number
  error: string
}): Promise<boolean> => {
  const changed = await params.tx.orm.public.Session.where({
    id: params.sessionId,
    podSizeGeneration: params.generation,
  }).updateAndCount({ podResizeError: params.error, podWaitingSince: null })
  return changed === 1
}

export const setSessionPodWaitingIn = async (params: {
  tx: Tx
  sessionId: string
  generation: number
  since: string | null
}): Promise<boolean> => {
  const changed = await params.tx.orm.public.Session.where({
    id: params.sessionId,
    podSizeGeneration: params.generation,
  }).updateAndCount({
    podWaitingSince: params.since === null ? null : new Date(params.since),
  })
  return changed === 1
}

export const takeSessionPodWaitIn = async (params: {
  tx: Tx
  sessionId: string
  generation: number
  since: string
}): Promise<boolean> => {
  const changed = await params.tx.orm.public.Session.where({
    id: params.sessionId,
    podSizeGeneration: params.generation,
    podWaitingSince: new Date(params.since),
  }).updateAndCount({ podWaitingSince: null })
  return changed === 1
}

export const setSessionPodWaitCancelledIn = async (params: {
  tx: Tx
  sessionId: string
  generation: number
  vcpus: number | null
  memoryGb: number | null
}): Promise<boolean> => {
  const changed = await params.tx.orm.public.Session.where({
    id: params.sessionId,
  }).updateAndCount({
    podDesiredVcpus: params.vcpus,
    podDesiredMemoryGb: params.memoryGb,
    podDesiredDiskGb: null,
    podSizeGeneration: params.generation,
    podAppliedGeneration: params.generation,
    podResizeError: null,
    podWaitingSince: null,
  })
  return changed === 1
}
