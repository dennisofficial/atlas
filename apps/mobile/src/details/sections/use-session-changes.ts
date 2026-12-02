import { httpStatusOf } from '@dltech/atlas-api-router'
import type { ChangedFile, SessionStatusOutput } from '@dltech/atlas-protocol'
import { type CheckoutChanges, changesSignalOf } from '@dltech/atlas-session-details'
import { useEffect, useMemo, useState } from 'react'

import { useAuth } from '../../auth/auth-provider'
import { createSessionLiveStore } from './session-live-store'
import { usePublishSessionLive, useSessionLive } from './use-session-live'

export enum EChangesLoad {
  Loading = 'loading',
  Ready = 'ready',
  Failed = 'failed',
}

export type TSessionChangesState =
  | { status: EChangesLoad.Loading }
  | { status: EChangesLoad.Ready; checkouts: CheckoutChanges[] }
  | { status: EChangesLoad.Failed; message: string; unavailable: boolean }

const REFETCH_DEBOUNCE_MS = 300
const SIGNED_OUT_MESSAGE = 'Signed out'
const READ_FAILURE = 'changes could not be read'
const UNAVAILABLE_STATUS = 503

const messageOf = (failure: unknown): string =>
  failure instanceof Error ? failure.message : READ_FAILURE

const failedStateOf = (failure: unknown): TSessionChangesState => ({
  status: EChangesLoad.Failed,
  message: messageOf(failure),
  unavailable: httpStatusOf(failure) === UNAVAILABLE_STATUS,
})

export const useSessionChanges = (args: {
  sessionId: string
  status: SessionStatusOutput | undefined
}): TSessionChangesState => {
  const { api } = useAuth()
  const { sessionId, status } = args
  const signal = changesSignalOf(status)
  const [mountSignal] = useState(signal)
  const [state, setState] = useState<TSessionChangesState>({ status: EChangesLoad.Loading })
  useEffect(() => {
    if (api === undefined) {
      setState({
        status: EChangesLoad.Failed,
        message: SIGNED_OUT_MESSAGE,
        unavailable: false,
      })
      return
    }
    let live = true
    const delay = signal === mountSignal ? 0 : REFETCH_DEBOUNCE_MS
    const timer = setTimeout(() => {
      api.sessions.changes.query({ sessionId }).then(
        (output) => {
          if (live) setState({ status: EChangesLoad.Ready, checkouts: output.checkouts })
        },
        (failure: unknown) => {
          if (!live) return
          const failed = failedStateOf(failure)
          setState((current) => (current.status === EChangesLoad.Ready ? current : failed))
        },
      )
    }, delay)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [api, sessionId, signal, mountSignal])
  return state
}

const liveChangesStore = createSessionLiveStore<readonly CheckoutChanges[]>()

export const usePublishLiveChanges = (args: {
  sessionId: string
  checkouts: readonly CheckoutChanges[] | undefined
}): void => {
  const value = useMemo(() => args.checkouts ?? [], [args.checkouts])
  usePublishSessionLive({ store: liveChangesStore, sessionId: args.sessionId, value })
}

export const useLiveChangedFile = (args: {
  sessionId: string
  checkoutId: string
  path: string
}): ChangedFile | undefined => {
  const checkouts = useSessionLive({ store: liveChangesStore, sessionId: args.sessionId })
  const checkout = checkouts?.find((row) => row.checkoutId === args.checkoutId)
  return checkout?.files.find((file) => file.path === args.path)
}
