import type { SessionSummary } from '@dltech/atlas-protocol'
import { useCallback, useEffect, useState } from 'react'

import { type SessionSummaryApi, resolveSessionSummary } from './resolve-session-summary'

export enum ESummaryState {
  Known = 'known',
  Resolving = 'resolving',
  Missing = 'missing',
}

export type TResolvedSessionSummary = {
  summary: SessionSummary | undefined
  state: ESummaryState
  retry: () => void
}

export const useResolvedSessionSummary = ({
  api,
  sessionId,
  needed,
}: {
  api: SessionSummaryApi | undefined
  sessionId: string
  needed: boolean
}): TResolvedSessionSummary => {
  const [summary, setSummary] = useState<SessionSummary | undefined>(undefined)
  const [state, setState] = useState<ESummaryState>(ESummaryState.Resolving)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    setSummary(undefined)
    if (!needed) {
      setState(ESummaryState.Known)
      return undefined
    }
    if (api === undefined) {
      setState(ESummaryState.Resolving)
      return undefined
    }
    let live = true
    setState(ESummaryState.Resolving)
    void resolveSessionSummary({ api, sessionId })
      .then((found) => {
        if (!live) return
        setSummary(found)
        setState(found === undefined ? ESummaryState.Missing : ESummaryState.Known)
      })
      .catch(() => {
        if (live) setState(ESummaryState.Missing)
      })
    return () => {
      live = false
    }
  }, [api, sessionId, needed, attempt])

  const retry = useCallback(() => setAttempt((current) => current + 1), [])

  return { summary, state, retry }
}
