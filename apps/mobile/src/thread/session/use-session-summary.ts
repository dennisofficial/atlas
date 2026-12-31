import type { ApiClient } from '@dltech/atlas-api-router'
import type { SessionSummary, StreamSessionRow } from '@dltech/atlas-protocol'
import { useMemo } from 'react'

import { ESummaryState, useResolvedSessionSummary } from './use-resolved-session-summary'

export type LiveSessionSummary = {
  summary: StreamSessionRow | SessionSummary | undefined
  state: ESummaryState
  retry: () => void
}

export const useSessionSummary = (args: {
  api: ApiClient | undefined
  sessionId: string
  rows: readonly StreamSessionRow[] | undefined
}): LiveSessionSummary => {
  const { api, sessionId, rows } = args
  const live = useMemo(() => rows?.find((row) => row.sessionId === sessionId), [rows, sessionId])
  const resolved = useResolvedSessionSummary({ api, sessionId, needed: live === undefined })
  return {
    summary: live ?? resolved.summary,
    state: live === undefined ? resolved.state : ESummaryState.Known,
    retry: resolved.retry,
  }
}
