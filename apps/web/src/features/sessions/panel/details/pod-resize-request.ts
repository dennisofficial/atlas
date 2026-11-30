import type { PodShape } from '@dltech/atlas-ui/ai/pod-section'

import type { PodSectionView } from './pod-section'

export const POD_RESIZE_TIMEOUT_MS = 20_000

export const POD_RESIZE_TIMEOUT_MESSAGE =
  'The sandbox did not answer within 20 seconds. It may still be starting.'

export type PodResizeRequest = {
  shape: PodShape
  diskGb?: number | undefined
  whenIdle: boolean
}

export type PodResizeRequestState =
  | { phase: 'idle' }
  | { phase: 'sending'; request: PodResizeRequest }
  | { phase: 'failed'; request: PodResizeRequest; error: string }

export const IDLE_POD_RESIZE_REQUEST: PodResizeRequestState = { phase: 'idle' }

export const podResizeFailureMessageOf = (failure: unknown): string =>
  failure instanceof Error && failure.message !== ''
    ? failure.message
    : 'The resize request could not be sent.'

const sameShape = (a: PodShape, b: PodShape): boolean =>
  a.vcpus === b.vcpus && a.memoryGb === b.memoryGb

export const podResizeSettledBy = (args: {
  request: PodResizeRequest
  view: PodSectionView
}): boolean => {
  const { request, view } = args
  if (request.diskGb !== undefined)
    return view.diskGb !== undefined && view.diskGb >= request.diskGb
  if (view.pendingShape !== undefined) return sameShape(view.pendingShape, request.shape)
  return sameShape(view.shape, request.shape)
}

export const podSectionWithRequestOf = (args: {
  view: PodSectionView
  state: PodResizeRequestState
}): PodSectionView => {
  const { view, state } = args
  if (state.phase === 'idle') return view
  const { request } = state
  return {
    ...view,
    pendingShape: request.shape,
    ...(request.diskGb === undefined ? {} : { pendingDiskGb: request.diskGb }),
    ...(state.phase === 'failed' ? { resizeError: state.error } : { resizeError: undefined }),
  }
}
