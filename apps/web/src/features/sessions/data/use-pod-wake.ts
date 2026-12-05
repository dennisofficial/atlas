'use client'

import { useCallback, useEffect, useState } from 'react'

export type PodWakeState = 'asleep' | 'waking' | 'failed' | 'elsewhere'

export function nextPodWakeState(args: {
  previous: PodWakeState
  event: 'wake' | 'live' | 'refused' | 'elsewhere' | 'gone'
}): PodWakeState {
  if (args.event === 'live' || args.event === 'gone') return 'asleep'
  if (args.event === 'refused') return args.previous === 'waking' ? 'failed' : args.previous
  if (args.event === 'elsewhere') return 'elsewhere'
  return 'waking'
}

export function usePodWake(args: { sessionId: string; live: boolean; wake: () => Promise<void> }): {
  state: PodWakeState
  message: string | undefined
  wakePod: () => void
} {
  const { sessionId, live, wake } = args
  const [local, setLocal] = useState<PodWakeState | 'idle'>('idle')
  const [message, setMessage] = useState<string | undefined>(undefined)
  const [liveBefore, setLiveBefore] = useState(live)

  useEffect(() => {
    if (live !== liveBefore) {
      setLiveBefore(live)
      if (live) {
        setLocal('idle')
        setMessage(undefined)
      }
    }
  }, [live, liveBefore])

  useEffect(() => {
    setLocal('idle')
    setMessage(undefined)
  }, [sessionId])

  const wakePod = useCallback(() => {
    if (local === 'waking') return
    setMessage(undefined)
    setLocal('waking')
    wake().then(
      () => undefined,
      (failure: unknown) => {
        setMessage(failure instanceof Error ? failure.message : undefined)
        setLocal((previous) =>
          previous === 'idle' ? previous : nextPodWakeState({ previous, event: 'refused' }),
        )
      },
    )
  }, [local, wake])

  if (live) return { state: 'asleep', message, wakePod }
  return { state: local === 'idle' ? 'asleep' : local, message, wakePod }
}
