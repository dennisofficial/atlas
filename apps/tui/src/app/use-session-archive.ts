import { useCallback, useEffect, useRef, useState } from 'react'

import { messageOf } from '../message-of'
import type { SessionApi } from './session-api'

export type SessionArchiveRow = { archivedAt: string | null; sandboxRemoved?: boolean | undefined }

export type SessionArchiveControl = {
  archived: boolean
  sandboxRemoved: boolean
  busy: boolean
  handleUnarchive: () => void
}

type Resolved = { sessionId: string; archived: boolean; sandboxRemoved: boolean }

export function useSessionArchive(args: {
  api: SessionApi
  sessionId: string
  row: SessionArchiveRow | undefined
  onProblem: (reason: string) => void
}): SessionArchiveControl {
  const [busy, setBusy] = useState(false)
  const [resolved, setResolved] = useState<Resolved | null>(null)
  const [restored, setRestored] = useState(false)
  const inFlight = useRef(false)
  const looked = useRef<string | null>(null)
  const problem = useRef(args.onProblem)
  problem.current = args.onProblem
  const { api, sessionId, row } = args

  useEffect(() => {
    setRestored(false)
    looked.current = null
    setResolved(null)
  }, [sessionId])

  useEffect(() => {
    if (row !== undefined || looked.current === sessionId) return
    looked.current = sessionId
    let live = true
    void api.sessionById(sessionId).then(
      (summary) => {
        if (!live) return
        setResolved({
          sessionId,
          archived: summary === null ? false : summary.archivedAt !== null,
          sandboxRemoved: summary?.sandboxRemoved === true,
        })
      },
      () => {
        if (!live) return
        problem.current('could not read this conversation — reload it from the session list')
      },
    )
    return () => {
      live = false
    }
  }, [api, row, sessionId])

  const held = resolved?.sessionId === sessionId ? resolved : null
  const unknownRow = row === undefined

  const archived = restored
    ? false
    : unknownRow
      ? held === null || held.archived
      : row.archivedAt !== null
  const sandboxRemoved = restored
    ? false
    : unknownRow
      ? held?.sandboxRemoved === true
      : row.sandboxRemoved === true

  const handleUnarchive = useCallback(() => {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    void api
      .archive({ sessionId, archived: false })
      .then(
        () => {
          setRestored(true)
          setResolved({ sessionId, archived: false, sandboxRemoved: false })
        },
        (failure: unknown) => {
          problem.current(`could not unarchive the session — ${messageOf(failure)}`)
        },
      )
      .finally(() => {
        inFlight.current = false
        setBusy(false)
      })
  }, [api, sessionId])

  return { archived, sandboxRemoved, busy, handleUnarchive }
}
