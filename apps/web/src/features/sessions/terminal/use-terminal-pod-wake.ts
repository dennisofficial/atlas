'use client'

import { api, cloudCall } from '@/lib/api-client'

import { usePodHold } from '../data/use-pod-hold'
import { usePodWake } from '../data/use-pod-wake'
import { usePodWakingLine } from '../panel/use-pod-waking-line'

const requestWake = (sessionId: string) => cloudCall(api.sessions.wake.mutate({ sessionId }))

export function useTerminalPodWake({
  sessionId,
  attached,
}: {
  sessionId: string
  attached: boolean
}) {
  usePodHold({ sessionId, active: attached })
  const { state, message, wakePod } = usePodWake({
    sessionId,
    live: attached,
    wake: () => requestWake(sessionId).then(() => undefined),
  })
  const wakingLine = usePodWakingLine()
  return { state, message, wakePod, wakingLine }
}
