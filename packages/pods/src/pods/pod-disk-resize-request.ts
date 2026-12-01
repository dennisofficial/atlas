import type { ControlPlane, ControlSessionRow } from '@dltech/atlas-control'
import { agent37MaxDiskGbOf } from '@dltech/atlas-core'
import { podResizeIdempotencyKey, type PodResizePayload } from '@dltech/atlas-jobs/pod-resize'

export type PodDiskResizeRequestDeps = {
  plane: Pick<ControlPlane, 'readSession' | 'recordPodDesired'>
  dispatch(args: { payload: PodResizePayload; idempotencyKey: string }): Promise<void>
}

export enum EPodDiskResizeRequest {
  Requested = 'requested',
  AlreadyRequested = 'already-requested',
  Redispatched = 'redispatched',
  NoSession = 'no-session',
  ShapeUnknown = 'shape-unknown',
}

const redispatchPending = async (args: {
  session: ControlSessionRow
  podSessionId: string
  dispatch: PodDiskResizeRequestDeps['dispatch']
}): Promise<EPodDiskResizeRequest> => {
  const { session } = args
  const applied =
    session.podAppliedGeneration !== null &&
    session.podAppliedGeneration >= session.podSizeGeneration
  if (applied) return EPodDiskResizeRequest.AlreadyRequested
  if (
    session.podDesiredVcpus === null ||
    session.podDesiredMemoryGb === null ||
    session.podDesiredDiskGb === null
  ) {
    return EPodDiskResizeRequest.AlreadyRequested
  }
  const payload: PodResizePayload = {
    sessionId: args.podSessionId,
    generation: session.podSizeGeneration,
    vcpus: session.podDesiredVcpus,
    memoryGb: session.podDesiredMemoryGb,
    diskGb: session.podDesiredDiskGb,
  }
  await args.dispatch({ payload, idempotencyKey: podResizeIdempotencyKey(payload) })
  return EPodDiskResizeRequest.Redispatched
}

export const requestPodDiskResize = async (args: {
  deps: PodDiskResizeRequestDeps
  podSessionId: string
  diskGb: number
}): Promise<EPodDiskResizeRequest> => {
  const { plane, dispatch } = args.deps
  const session = await plane.readSession({ sessionId: args.podSessionId })
  if (session === undefined) return EPodDiskResizeRequest.NoSession
  const vcpus = session.podActualVcpus ?? session.podDesiredVcpus
  const memoryGb = session.podActualMemoryGb ?? session.podDesiredMemoryGb
  const diskGb =
    vcpus === null || memoryGb === null
      ? args.diskGb
      : Math.min(args.diskGb, agent37MaxDiskGbOf({ vcpus, memoryGb }))
  if (
    session.podDesiredDiskGb !== null &&
    session.podDesiredDiskGb >= diskGb &&
    session.podResizeError === null
  ) {
    return await redispatchPending({ session, podSessionId: args.podSessionId, dispatch })
  }
  if (vcpus === null || memoryGb === null) return EPodDiskResizeRequest.ShapeUnknown
  const generation = await plane.recordPodDesired({
    sessionId: args.podSessionId,
    vcpus,
    memoryGb,
    diskGb,
  })
  const payload: PodResizePayload = {
    sessionId: args.podSessionId,
    generation,
    vcpus,
    memoryGb,
    diskGb,
  }
  await dispatch({ payload, idempotencyKey: podResizeIdempotencyKey(payload) })
  return EPodDiskResizeRequest.Requested
}
