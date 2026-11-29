'use client'

import { useEffect } from 'react'

import type { PodBusy } from '@dltech/atlas-core'
import type { PodShape } from '@dltech/atlas-ui/ai/pod-section'

import {
  useDiskResizeConfirmation,
  useShapeResizeConfirmation,
} from '@/features/pods/pod-resize-confirmation'

import { cancelPodResize, resizePod } from '../../data/pod-resources'
import { sessionsApi } from '../../data/sessions-api'
import {
  podResizeSettledBy,
  podSectionWithRequestOf,
  type PodResizeRequest,
} from './pod-resize-request'
import type { PodSectionView } from './pod-section'
import { usePodResizeRequest } from './use-pod-resize-request'

export function useSessionPodResize(args: {
  sessionId: string
  busy: PodBusy
  view: PodSectionView
}) {
  const { sessionId, busy, view } = args
  const sendResize = (request: PodResizeRequest) =>
    resizePod({
      api: sessionsApi,
      sessionId,
      vcpus: request.shape.vcpus,
      memoryGb: request.shape.memoryGb,
      diskGb: request.diskGb,
      whenIdle: request.whenIdle,
    })
  const resize = usePodResizeRequest({ send: sendResize })
  const { state, dismiss } = resize

  useEffect(() => {
    if (state.phase === 'idle') return
    if (podResizeSettledBy({ request: state.request, view })) dismiss()
  }, [state, view, dismiss])

  const { confirmation, handleResize } = useShapeResizeConfirmation({
    busy,
    onResize: async ({ shape, whenIdle }) => resize.request({ shape, whenIdle }),
  })
  const disk = useDiskResizeConfirmation({
    busy,
    onResize: async ({ diskGb, whenIdle }) =>
      resize.request({ shape: view.shape, diskGb, whenIdle }),
  })

  const handleShape = (shape: PodShape) => {
    if (state.phase === 'sending') return Promise.resolve()
    if (state.phase === 'failed') return Promise.resolve(resize.retry())
    return handleResize(shape)
  }
  const handleGrow = (diskGb: number) => {
    if (state.phase !== 'idle') return Promise.resolve()
    return disk.handleGrow(diskGb)
  }
  const handleResizeNow = async () => {
    const shape = view.pendingShape
    if (shape === undefined) return
    await resizePod({
      api: sessionsApi,
      sessionId,
      vcpus: shape.vcpus,
      memoryGb: shape.memoryGb,
      whenIdle: false,
    })
  }
  const handleCancelResize = async () => {
    await cancelPodResize({ api: sessionsApi, sessionId })
  }

  return {
    section: podSectionWithRequestOf({ view, state }),
    failed: state.phase === 'failed',
    shapeConfirmation: confirmation,
    diskConfirmation: disk.confirmation,
    handleShape,
    handleGrow,
    handleResizeNow,
    handleCancelResize,
    handleDismiss: dismiss,
  }
}
