import type { ApiClient } from '@dltech/atlas-api-router'
import { requestResume, resumePendingOf } from '@dltech/atlas-client/session'
import type { SessionSnapshot } from '@dltech/atlas-client/stream'
import { resumePointOf } from '@dltech/atlas-core'
import { useCallback, useMemo } from 'react'

import { type RowResume, resumeRowIdOf } from '../stopped-line'
import type { ThreadView } from './rows'

const RESUME_FAILED = 'Resume failed. Try again.'

export const useSessionResume = (args: {
  sessionId: string
  api: ApiClient | undefined
  snapshot: Pick<SessionSnapshot, 'foldable' | 'status'>
  view: Pick<ThreadView, 'rows'>
  onNotice: (notice: string) => void
}): RowResume => {
  const { sessionId, api, snapshot, view, onNotice } = args
  const point = useMemo(() => resumePointOf({ events: snapshot.foldable }), [snapshot.foldable])
  const rowId = useMemo(() => resumeRowIdOf({ rows: view.rows, point }), [view.rows, point])
  const pending = resumePendingOf(snapshot.status?.commands)

  const handleResume = useCallback(() => {
    if (api === undefined) return
    requestResume({
      api: { command: (input) => api.sessions.command.mutate(input) },
      sessionId,
    }).catch(() => onNotice(RESUME_FAILED))
  }, [api, sessionId, onNotice])

  return useMemo(() => ({ rowId, pending, onResume: handleResume }), [rowId, pending, handleResume])
}
