'use client'

import { createSessionsFeed, gcSessionLog, type SessionsFeed } from '@dltech/atlas-client/stream'
import type { SessionSummary } from '@dltech/atlas-protocol'
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import { refreshBacklog } from '@/features/backlog/data/backlog-api'
import { fetchSessions } from '@/features/sessions/data/sessions-api'
import { sessionLog, sessionStream } from '@/features/sessions/data/session-stream'
import { track } from '@/lib/analytics/analytics'
import { sidebarSnapshotProps } from '@/lib/analytics/perf'
import { ROUTINES_KEY, SESSIONS_KEY } from '@/lib/cloud-keys'

import { requestProjectsRefresh } from './use-project-reorder'

const NONE: readonly SessionSummary[] = []

const feeds = new WeakMap<QueryClient, SessionsFeed>()

const feedOf = (queryClient: QueryClient): SessionsFeed => {
  const existing = feeds.get(queryClient)
  if (existing !== undefined) return existing
  const mountedAt = performance.now()
  let snapshotReported = false
  const feed = createSessionsFeed({
    follow: () => sessionStream().followSessions(),
    write: (rows) => {
      queryClient.setQueryData([SESSIONS_KEY], rows)
      if (snapshotReported) return
      snapshotReported = true
      track(
        'sidebar_stream_snapshot',
        sidebarSnapshotProps({ rows: rows.length, mountedAt, now: performance.now() }),
      )
    },
    onProjectsChanged: () => requestProjectsRefresh(queryClient),
    onBacklogChanged: (projectId) => void refreshBacklog({ client: queryClient, projectId }),
    onRoutinesChanged: () => void queryClient.invalidateQueries({ queryKey: [ROUTINES_KEY] }),
  })
  feeds.set(queryClient, feed)
  return feed
}

export function useSessions(): readonly SessionSummary[] {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: [SESSIONS_KEY],
    queryFn: fetchSessions,
    staleTime: Infinity,
  })
  useEffect(() => feedOf(queryClient).retain(), [queryClient])
  const rows = query.data
  useEffect(() => {
    if (rows === undefined) return
    void gcSessionLog({
      log: sessionLog(),
      sessions: rows.map((row) => ({
        sessionId: row.sessionId,
        archived: row.archivedAt !== null && row.archivedAt !== undefined,
      })),
    })
  }, [rows])
  return rows ?? NONE
}
