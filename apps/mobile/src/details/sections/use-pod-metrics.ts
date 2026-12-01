import type { ApiClient } from '@dltech/atlas-api-router'
import { podMetricsFrameSchema } from '@dltech/atlas-protocol'
import { type PodMetricsSample, seriesAfter } from '@dltech/atlas-session-details'
import { useEffect, useState } from 'react'

const NONE: readonly PodMetricsSample[] = []
const RESUBSCRIBE_MS = 2_000
const UNAVAILABLE_BACKOFF_MAX_MS = 30_000

export type PodMetricsState = {
  series: readonly PodMetricsSample[]
  unavailable: boolean
}

const IDLE: PodMetricsState = { series: NONE, unavailable: false }

export const usePodMetrics = (args: {
  api: ApiClient | undefined
  sessionId: string
  enabled: boolean
}): PodMetricsState => {
  const { api, sessionId, enabled } = args
  const [state, setState] = useState<PodMetricsState>(IDLE)
  useEffect(() => {
    setState(IDLE)
    if (!enabled || api === undefined) return undefined
    let stopped = false
    let active: { unsubscribe: () => void } | undefined
    let retry: ReturnType<typeof setTimeout> | undefined
    let backoffMs = RESUBSCRIBE_MS
    const close = (): void => {
      clearTimeout(retry)
      retry = undefined
      const previous = active
      active = undefined
      previous?.unsubscribe()
    }
    const resubscribe = (delayMs: number): void => {
      if (stopped) return
      close()
      retry = setTimeout(open, delayMs)
    }
    const open = (): void => {
      if (stopped) return
      const subscription = api.sessions.podMetrics.subscribe(
        { sessionId },
        {
          onData: (value: unknown) => {
            const frame = podMetricsFrameSchema.safeParse(value)
            if (!frame.success) return
            if (frame.data.type === 'unavailable') {
              setState((current) => ({ series: current.series, unavailable: true }))
              resubscribe(backoffMs)
              backoffMs = Math.min(backoffMs * 2, UNAVAILABLE_BACKOFF_MAX_MS)
              return
            }
            backoffMs = RESUBSCRIBE_MS
            setState((current) => ({
              series: seriesAfter({ series: current.series, frame: frame.data }),
              unavailable: false,
            }))
          },
          onError: () => resubscribe(RESUBSCRIBE_MS),
          onComplete: () => resubscribe(RESUBSCRIBE_MS),
        },
      )
      if (stopped) subscription.unsubscribe()
      else active = subscription
    }
    open()
    return () => {
      stopped = true
      close()
    }
  }, [api, enabled, sessionId])
  return enabled ? state : IDLE
}
