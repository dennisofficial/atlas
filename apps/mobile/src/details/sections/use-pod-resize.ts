import type { ApiClient } from '@dltech/atlas-api-router'
import type { PodBusy } from '@dltech/atlas-core'
import {
  cancelPodResize,
  type PodResizeApi,
  type PodSectionView,
  type PodShape,
  podResizeSettledBy,
  podSectionWithRequestOf,
  resizePod,
} from '@dltech/atlas-session-details'
import { useCallback, useEffect, useRef } from 'react'

import { SIGN_IN_REQUIRED } from './pod-failure'
import { EBusyResizeChoice, confirmBusyResize } from './pod-confirm'
import { POD_RESTART_BODY, podDiskRestartBody } from './pod-model'
import { usePodResizeRequest } from './use-pod-resize-request'

const resizeApiOf = (api: ApiClient | undefined): PodResizeApi => ({
  command: (input) => {
    if (api === undefined) return Promise.reject(new Error(SIGN_IN_REQUIRED))
    return api.sessions.command.mutate(input)
  },
})

export const usePodResize = (args: {
  api: ApiClient | undefined
  sessionId: string
  busy: PodBusy
  view: PodSectionView
}) => {
  const { api, sessionId, busy, view } = args
  const resizeApi = resizeApiOf(api)
  const resize = usePodResizeRequest({
    send: (request) =>
      resizePod({
        api: resizeApi,
        sessionId,
        vcpus: request.shape.vcpus,
        memoryGb: request.shape.memoryGb,
        diskGb: request.diskGb,
        whenIdle: request.whenIdle,
      }),
  })
  const { state, dismiss } = resize

  useEffect(() => {
    if (state.phase === 'idle') return
    if (podResizeSettledBy({ request: state.request, view })) dismiss()
  }, [state, view, dismiss])

  const requestConfirmed = async (target: {
    shape: PodShape
    diskGb?: number
    detail: string
  }): Promise<void> => {
    const { detail, ...size } = target
    if (!busy.busy) {
      resize.request({ ...size, whenIdle: false })
      return
    }
    const choice = await confirmBusyResize({ running: busy.running, detail })
    if (choice === EBusyResizeChoice.Decline) return
    resize.request({ ...size, whenIdle: choice === EBusyResizeChoice.Wait })
  }

  const shape = async (picked: PodShape): Promise<void> => {
    if (state.phase === 'sending') return
    if (state.phase === 'failed') {
      resize.retry()
      return
    }
    await requestConfirmed({ shape: picked, detail: POD_RESTART_BODY })
  }
  const grow = async (diskGb: number): Promise<void> => {
    if (state.phase !== 'idle') return
    await requestConfirmed({ shape: view.shape, diskGb, detail: podDiskRestartBody(diskGb) })
  }
  const latest = useRef({ shape, grow })
  latest.current = { shape, grow }

  const handleShape = useCallback((picked: PodShape) => latest.current.shape(picked), [])
  const handleGrow = useCallback((diskGb: number) => latest.current.grow(diskGb), [])
  const handleResizeNow = async (): Promise<void> => {
    const pending = view.pendingShape
    if (pending === undefined) return
    await resizePod({
      api: resizeApi,
      sessionId,
      vcpus: pending.vcpus,
      memoryGb: pending.memoryGb,
      whenIdle: false,
    })
  }
  const handleCancelResize = (): Promise<void> => cancelPodResize({ api: resizeApi, sessionId })

  return {
    section: podSectionWithRequestOf({ view, state }),
    failed: state.phase === 'failed',
    handleShape,
    handleGrow,
    handleResizeNow,
    handleCancelResize,
    handleDismiss: dismiss,
  }
}
