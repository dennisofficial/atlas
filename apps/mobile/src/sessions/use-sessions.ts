import { createSessionsFeed, gcSessionLog } from '@dltech/atlas-client/stream'
import type { SessionSummary, StreamSessionRow } from '@dltech/atlas-protocol'
import { useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useAuth } from '../auth/auth-provider'
import { sessionLog } from '../thread/session/session-cache'
import { sessionStream } from '../thread/session/session-stream'
import { archiveStatesOf } from './archive-states'
import {
  applyArchiveOverrides,
  NO_ARCHIVE_OVERRIDES,
  settledArchiveOverrides,
  type TArchiveOverrides,
  withArchiveOverride,
} from './archive-overrides'
import { loadProjects, loadSessions } from './load-sessions'
import { notifyProjectsChanged } from './projects-change'
import { type IProjectSummary, type ISessionPartition, partitionSessions } from './session-groups'
import { stableSessionRowsOf } from './stable-session-rows'

export enum ELoadState {
  Loading = 'loading',
  Ready = 'ready',
  Failed = 'failed',
}

const EMPTY: ISessionPartition = { groups: [], archived: [] }

export type TSetArchiveOverride = (args: {
  sessionId: string
  archivedAt: string | null | undefined
}) => void

export const useSessions = () => {
  const { api } = useAuth()
  const [projects, setProjects] = useState<readonly IProjectSummary[] | undefined>(undefined)
  const [sessions, setSessions] = useState<readonly SessionSummary[] | undefined>(undefined)
  const [live, setLive] = useState<readonly StreamSessionRow[] | undefined>(undefined)
  const [loadState, setLoadState] = useState(ELoadState.Loading)
  const [refreshing, setRefreshing] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [archiveOverrides, setArchiveOverrides] = useState<TArchiveOverrides>(NO_ARCHIVE_OVERRIDES)
  const heldLive = useRef<readonly StreamSessionRow[] | undefined>(undefined)
  const liveVersion = useRef(0)
  const requestSeq = useRef(0)
  const newestProjects = useRef(0)
  const newestSessions = useRef(0)
  const projectsRefresh = useRef({ inFlight: false, pending: false })

  const applyProjects = useCallback(
    ({ token, next }: { token: number; next: readonly IProjectSummary[] }) => {
      if (token < newestProjects.current) return
      newestProjects.current = token
      setProjects(next)
    },
    [],
  )

  const refreshProjects = useCallback(async () => {
    if (api === undefined) return
    const state = projectsRefresh.current
    if (state.inFlight) {
      state.pending = true
      return
    }
    state.inFlight = true
    try {
      do {
        state.pending = false
        const token = requestSeq.current + 1
        requestSeq.current = token
        try {
          applyProjects({ token, next: await loadProjects({ api }) })
        } catch {}
      } while (state.pending)
    } finally {
      state.inFlight = false
    }
  }, [api, applyProjects])

  const handleProjectsChanged = useCallback(() => {
    void refreshProjects()
  }, [refreshProjects])

  useEffect(() => {
    if (api === undefined) return undefined
    heldLive.current = undefined
    return createSessionsFeed({
      follow: () => sessionStream(api).followSessions(),
      write: (rows) => {
        const stable = stableSessionRowsOf({ previous: heldLive.current, next: rows })
        if (stable === heldLive.current) return
        heldLive.current = stable
        liveVersion.current += 1
        setLive(stable)
      },
      onProjectsChanged: () => {
        notifyProjectsChanged()
        handleProjectsChanged()
      },
    }).retain()
  }, [api, handleProjectsChanged])

  const load = useCallback(async () => {
    if (api === undefined) return
    const loadedAt = Date.now()
    const token = requestSeq.current + 1
    requestSeq.current = token
    const liveBefore = liveVersion.current
    try {
      const fresh = await loadSessions({ api })
      applyProjects({ token, next: fresh.projects })
      if (token >= newestSessions.current) {
        newestSessions.current = token
        setSessions(fresh.sessions)
        setNow(loadedAt)
        setLoadState(ELoadState.Ready)
        if (liveVersion.current === liveBefore) {
          heldLive.current = undefined
          setLive(undefined)
        }
      }
      setArchiveOverrides((current) =>
        settledArchiveOverrides({ overrides: current, sessions: fresh.sessions }),
      )
    } catch {
      setLoadState((current) => (current === ELoadState.Ready ? current : ELoadState.Failed))
    }
  }, [api, applyProjects])

  useFocusEffect(
    useCallback(() => {
      void load()
    }, [load]),
  )

  const refresh = async () => {
    setRefreshing(true)
    await load()
    setRefreshing(false)
  }

  const setArchiveOverride: TSetArchiveOverride = useCallback(({ sessionId, archivedAt }) => {
    setArchiveOverrides((current) =>
      withArchiveOverride({ overrides: current, sessionId, archivedAt }),
    )
  }, [])

  const listed = live ?? sessions
  useEffect(() => {
    if (listed === undefined) return
    void gcSessionLog({ log: sessionLog(), sessions: archiveStatesOf(listed) })
  }, [listed])

  const partition = useMemo(
    () =>
      projects === undefined || listed === undefined
        ? EMPTY
        : partitionSessions({
            projects,
            sessions: applyArchiveOverrides({ sessions: listed, overrides: archiveOverrides }),
          }),
    [projects, listed, archiveOverrides],
  )

  return { partition, loadState, refreshing, refresh, reload: load, now, setArchiveOverride }
}
