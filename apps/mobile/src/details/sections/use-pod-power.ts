import type { ApiClient } from '@dltech/atlas-api-router'
import type { EPodPowerPhase } from '@dltech/atlas-core'
import {
  nextPodPower,
  POD_SLEEP_DEADLINE_MS,
  POD_WAKE_DEADLINE_MS,
  type PodDeclaredState,
  type PodPowerEvent,
  type PodPowerState,
  podPowerDeadlineOf,
  podPowerSettled,
} from '@dltech/atlas-session-details'
import { useCallback, useEffect, useState } from 'react'

import { isPodTurnRunning, podFailureMessageOf, SIGN_IN_REQUIRED } from './pod-failure'

export type PodPower = {
  state: PodPowerState
  message: string | undefined
  sleep: () => void
  forceSleep: () => void
  wake: () => void
  cancel: () => void
}

export const usePodPower = (args: {
  api: ApiClient | undefined
  sessionId: string
  declared: PodDeclaredState
  power: EPodPowerPhase | undefined
}): PodPower => {
  const { api, sessionId, declared, power } = args
  const [state, setState] = useState<PodPowerState>({ phase: 'awake' })
  const [message, setMessage] = useState<string | undefined>(undefined)

  const move = useCallback((event: PodPowerEvent) => {
    setState((previous) => nextPodPower({ state: previous, event }))
  }, [])

  useEffect(() => {
    setState((previous) => podPowerSettled({ state: previous, declared, power }))
  }, [declared, power, state])

  useEffect(() => {
    const deadline = podPowerDeadlineOf({
      phase: state.phase,
      wakeDeadlineMs: POD_WAKE_DEADLINE_MS,
      sleepDeadlineMs: POD_SLEEP_DEADLINE_MS,
    })
    if (deadline === undefined) return undefined
    const timer = setTimeout(() => {
      setMessage(deadline.failure)
      setState({ phase: 'awake' })
    }, deadline.afterMs)
    return () => clearTimeout(timer)
  }, [state.phase])

  const sleep = useCallback(
    (force: boolean) => {
      setMessage(undefined)
      if (api === undefined) {
        setMessage(SIGN_IN_REQUIRED)
        return
      }
      move({ type: 'sleep' })
      api.sessions.sleepPod.mutate({ sessionId, ...(force ? { force } : {}) }).then(
        () => move({ type: 'sleeping' }),
        (failure: unknown) => {
          setMessage(podFailureMessageOf(failure))
          move({ type: isPodTurnRunning(failure) ? 'turn-running' : 'cancel' })
        },
      )
    },
    [api, sessionId, move],
  )

  const handleSleep = useCallback(() => sleep(false), [sleep])
  const handleForceSleep = useCallback(() => sleep(true), [sleep])
  const handleWake = useCallback(() => {
    setMessage(undefined)
    if (api === undefined) {
      setMessage(SIGN_IN_REQUIRED)
      return
    }
    move({ type: 'wake' })
    api.sessions.wakePod.mutate({ sessionId }).catch((failure: unknown) => {
      setMessage(podFailureMessageOf(failure))
      move({ type: 'cancel' })
    })
  }, [api, sessionId, move])
  const handleCancel = useCallback(() => move({ type: 'cancel' }), [move])

  return {
    state,
    message,
    sleep: handleSleep,
    forceSleep: handleForceSleep,
    wake: handleWake,
    cancel: handleCancel,
  }
}
