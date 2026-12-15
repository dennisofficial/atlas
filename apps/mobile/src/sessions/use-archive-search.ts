import type { SessionSummary } from '@dltech/atlas-protocol'
import { useCallback, useEffect, useRef, useState } from 'react'

import { useAuth } from '../auth/auth-provider'
import {
  ARCHIVE_SEARCH_DEBOUNCE_MS,
  type ArchiveCursor,
  appendArchivePage,
  archiveListInputOf,
  nextArchiveCursorOf,
  withoutArchiveSession,
} from './archive-query'

export const RESTORE_FAILURE = 'Could not restore this session.'

export type ArchiveSearch = {
  sessions: readonly SessionSummary[]
  loaded: boolean
  failed: boolean
  loadingMore: boolean
  hasMore: boolean
  query: string
  restored: string | null
  restoreFailure: string | null
  setQuery: (text: string) => void
  reload: () => void
  loadMore: () => void
  restore: (sessionId: string) => void
}

export const useArchiveSearch = ({
  projectId,
}: {
  projectId: string | null | undefined
}): ArchiveSearch => {
  const { api } = useAuth()
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [sessions, setSessions] = useState<readonly SessionSummary[]>([])
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [cursor, setCursor] = useState<ArchiveCursor | undefined>(undefined)
  const [restored, setRestored] = useState<string | null>(null)
  const [restoreFailure, setRestoreFailure] = useState<string | null>(null)
  const generation = useRef(0)

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query), ARCHIVE_SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [query])

  const load = useCallback(async () => {
    if (api === undefined) return
    generation.current += 1
    const mine = generation.current
    const input = archiveListInputOf({ projectId, search })
    try {
      const page = await api.sessions.list.query(input)
      if (mine !== generation.current) return
      setSessions(page.sessions)
      setCursor(nextArchiveCursorOf({ page: page.sessions, limit: input.limit }))
      setFailed(false)
    } catch {
      if (mine !== generation.current) return
      setSessions([])
      setCursor(undefined)
      setFailed(true)
    }
    if (mine !== generation.current) return
    setLoaded(true)
  }, [api, projectId, search])

  useEffect(() => {
    setLoaded(false)
    void load()
  }, [load])

  const reload = useCallback(() => {
    setLoaded(false)
    void load()
  }, [load])

  const loadMore = useCallback(() => {
    if (api === undefined || cursor === undefined || loadingMore) return
    const mine = generation.current
    setLoadingMore(true)
    const input = archiveListInputOf({ projectId, search, after: cursor })
    void api.sessions.list
      .query(input)
      .then((page) => {
        if (mine !== generation.current) return
        setSessions((current) => appendArchivePage({ sessions: current, page: page.sessions }))
        setCursor(nextArchiveCursorOf({ page: page.sessions, limit: input.limit }))
      })
      .catch(() => undefined)
      .finally(() => setLoadingMore(false))
  }, [api, projectId, search, cursor, loadingMore])

  const restore = useCallback(
    (sessionId: string) => {
      if (api === undefined) return
      setRestoreFailure(null)
      void api.sessions.archive
        .mutate({ sessionId, archived: false })
        .then(() => {
          setSessions((current) => withoutArchiveSession({ sessions: current, sessionId }))
          setRestored(sessionId)
        })
        .catch(() => setRestoreFailure(RESTORE_FAILURE))
    },
    [api],
  )

  return {
    sessions,
    loaded,
    failed,
    loadingMore,
    hasMore: cursor !== undefined,
    query,
    restored,
    restoreFailure,
    setQuery,
    reload,
    loadMore,
    restore,
  }
}
