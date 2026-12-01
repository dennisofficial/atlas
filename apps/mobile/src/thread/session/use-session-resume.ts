import type { ApiClient } from '@dltech/atlas-api-router'
import { requestResume, resumePendingOf as queuedResumeOf } from '@dltech/atlas-client/session'
import type { SessionSnapshot } from '@dltech/atlas-client/stream'
import { resumePointOf } from '@dltech/atlas-core'
import { useCallback, useMemo, useRef, useState } from 'react'

import { type RowResume, resumeRowIdOf } from '../stopped-line'
import { resumeFailureNoticeOf, resumePendingOf } from './resume-state'
import type { ThreadView } from './rows'

export const useSessionResume = (args: {
  sessionId: string
  agentId?: string | undefined
  api: ApiClient | undefined
  snapshot: Pick<SessionSnapshot, 'foldable' | 'status'>
  view: Pick<ThreadView, 'rows'>
  onNotice: (notice: string) => void
}): RowResume => {
  const { sessionId, agentId, api, snapshot, view, onNotice } = args
  const [inFlight, setInFlight] = useState(false)
  const sending = useRef(false)
  const point = useMemo(() => resumePointOf({ events: snapshot.foldable }), [snapshot.foldable])
  const rowId = useMemo(() => resumeRowIdOf({ rows: view.rows, point }), [view.rows, point])
  const pending = resumePendingOf({
    inFlight,
    queued: queuedResumeOf(snapshot.status?.commands),
  })

  const handleResume = useCallback(() => {
    if (api === undefined || sending.current) return
    sending.current = true
    setInFlight(true)
    requestResume({
      api: { command: (input) => api.sessions.command.mutate(input) },
      sessionId,
      agentId,
    })
      .catch((failure: unknown) => onNotice(resumeFailureNoticeOf(failure)))
      .finally(() => {
        sending.current = false
        setInFlight(false)
      })
  }, [api, sessionId, agentId, onNotice])

  return useMemo(() => ({ rowId, pending, onResume: handleResume }), [rowId, pending, handleResume])
}
