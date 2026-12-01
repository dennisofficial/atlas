'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import {
  IDLE_POD_RESIZE_REQUEST,
  POD_RESIZE_TIMEOUT_MESSAGE,
  POD_RESIZE_TIMEOUT_MS,
  podResizeFailureMessageOf,
  type PodResizeRequest,
  type PodResizeRequestState,
} from '@dltech/atlas-session-details'

export function usePodResizeRequest(args: {
  send: (request: PodResizeRequest) => Promise<void>
  timeoutMs?: number | undefined
}) {
  const { send, timeoutMs = POD_RESIZE_TIMEOUT_MS } = args
  const [state, setState] = useState<PodResizeRequestState>(IDLE_POD_RESIZE_REQUEST)
  const attempt = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const sendRef = useRef(send)
  sendRef.current = send

  const stopTimer = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = undefined
  }, [])

  const request = useCallback(
    (next: PodResizeRequest) => {
      stopTimer()
      attempt.current += 1
      const id = attempt.current
      const settle = (settled: PodResizeRequestState) => {
        if (attempt.current === id) setState(settled)
      }
      setState({ phase: 'sending', request: next })
      timer.current = setTimeout(
        () => settle({ phase: 'failed', request: next, error: POD_RESIZE_TIMEOUT_MESSAGE }),
        timeoutMs,
      )
      sendRef.current(next).then(
        () => {
          if (attempt.current !== id) return
          stopTimer()
          settle(IDLE_POD_RESIZE_REQUEST)
        },
        (failure: unknown) => {
          if (attempt.current !== id) return
          stopTimer()
          settle({
            phase: 'failed',
            request: next,
            error: podResizeFailureMessageOf(failure),
          })
        },
      )
    },
    [stopTimer, timeoutMs],
  )

  const retry = useCallback(() => {
    if (state.phase === 'failed') request(state.request)
  }, [request, state])

  const dismiss = useCallback(() => {
    stopTimer()
    attempt.current += 1
    setState(IDLE_POD_RESIZE_REQUEST)
  }, [stopTimer])

  useEffect(
    () => () => {
      stopTimer()
      attempt.current += 1
    },
    [stopTimer],
  )

  return { state, request, retry, dismiss }
}
