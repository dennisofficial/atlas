import type { KeyEvent } from '@opentui/core'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { createSessionsFeed, type FollowedSessionList } from '@dltech/atlas-client/stream'
import type { RepoTrackingNotice } from '@dltech/atlas-core'
import type { SessionModelChoice, StreamSessionRow } from '@dltech/atlas-protocol'

import {
  loadingThreads,
  matchingThreads,
  moveSelection,
  selectedNotice,
  selectedThread,
  withChips,
  withQuery,
  withThreads,
  type ThreadRow,
  type ThreadsState,
} from '../ui/threads-model'
import { chipsByThread, ENoticeAction, EThreadFocus, reposOfRows } from '../ui/thread-polling'
import type { OpenRequest } from './launch-flags'
import { projectStepOf } from './project-reorder'
import { noticeKeyAfter } from './session-notice-keys'
import { archivedThreadRowOf, useResumeTo } from './session-resume'
import { useRepoTracking } from './use-repo-tracking'
import type { SessionGithubApi } from './session-github-api'
import { sessionListingOf, type SessionListing, type SessionProject } from './session-groups'
import { useArchivedSessions, type ArchivedSessionsControl } from './use-archived-sessions'
import { useProjectCommits, type ProjectCommitsControl } from './use-project-commits'
import {
  useSessionProjects,
  type SessionProjectsControl,
  type SessionProjectsPort,
} from './use-session-projects'
import type { SessionArchiveApi } from './session-archive-api'
import type { SessionProjectsApi } from './session-projects-api'

export type { SessionProjectsPort }

export type SessionListControl = {
  state: ThreadsState
  rows: readonly StreamSessionRow[]
  rowOf: (sessionId: string) => StreamSessionRow | undefined
  handlePick: (row: ThreadRow) => void
  handleQuery: (query: string) => void
  handleKey: (key: KeyEvent) => void
  handleProjectsShown: () => void
  handleTrackingShown: () => void
  handleInstallNotice: (installUrl: string) => void
  handleDismissNotice: (repoFullName: string) => void
  modelOf: (sessionId: string) => SessionModelChoice | null
  projectNameOf: (projectId: string | null) => string | null
  archived: ArchivedSessionsControl
  commits: ProjectCommitsControl
}

export function useSessionList(args: {
  follow: () => FollowedSessionList
  onPick: (row: ThreadRow) => void
  now: () => number
  projects?: SessionProjectsPort | null
  archive?: SessionArchiveApi | null
  commitsApi?: Pick<SessionProjectsApi, 'recentCommits'> | null
  trackingApi?: Pick<SessionGithubApi, 'repoTracking' | 'dismissAppInstallNotice'> | null
  openUrl?: (url: string) => unknown
  pendingOpen?: OpenRequest | null
  lastSessionId?: string | null
  onRows?: (rows: readonly StreamSessionRow[]) => void
  onProblem?: (reason: string) => void
}): SessionListControl {
  const { follow, onPick, now } = args
  const held = useRef<ThreadsState>(loadingThreads({ now: now() }))
  const [state, setState] = useState<ThreadsState>(held.current)
  const models = useRef<ReadonlyMap<string, SessionModelChoice>>(new Map())
  const [rows, setRows] = useState<readonly StreamSessionRow[]>([])
  const heldRows = useRef<readonly StreamSessionRow[]>([])
  const heldProjects = useRef<readonly SessionProject[] | null>(null)
  const listing = useRef<SessionListing | null>(null)
  const argsRef = useRef(args)
  argsRef.current = args

  const put = useCallback((next: ThreadsState) => {
    held.current = next
    setState(next)
  }, [])

  const rebuildHeld = useRef<() => void>(() => undefined)
  const tracking = useRepoTracking({
    api: () => argsRef.current.trackingApi,
    onCoverage: () => rebuildHeld.current(),
    onProblem: (reason) => argsRef.current.onProblem?.(reason),
  })
  const handleDismissNotice = useCallback(
    (repoFullName: string) => tracking.dismiss(repoFullName),
    [tracking],
  )
  const handleInstallNotice = useCallback(
    (installUrl: string) => {
      const launch = argsRef.current.openUrl?.(installUrl)
      void Promise.resolve(launch).then(
        () => tracking.refresh(),
        () => tracking.refresh(),
      )
    },
    [tracking],
  )
  const handleTrackingShown = useCallback(() => tracking.refresh(), [tracking])

  const resumeTo = useResumeTo({
    pendingOpen: () => argsRef.current.pendingOpen,
    lastSessionId: () => argsRef.current.lastSessionId ?? null,
    archive: () => argsRef.current.archive,
    onPick,
    onProblem: (reason) => argsRef.current.onProblem?.(reason),
  })

  const rebuild = useCallback((): SessionListing => {
    const current = held.current
    const selected = matchingThreads(current)[current.index]?.threadId
    const coverage = tracking.lookup()
    const next = sessionListingOf({
      rows: heldRows.current,
      projects: heldProjects.current,
      now: now(),
      tracking: coverage,
    })
    listing.current = next
    const rebuilt = withThreads({
      state: { ...current, flatRows: next.flatRows, groups: next.groups },
      rows: next.rows,
    })
    const chipped = withChips({
      state: rebuilt,
      chips: chipsByThread({ rows: next.rows, tracking: coverage }),
    })
    const selectedIndex =
      selected === undefined
        ? -1
        : matchingThreads(chipped).findIndex((row) => row.threadId === selected)
    const chosen = selectedIndex >= 0 ? { ...chipped, index: selectedIndex } : chipped
    const focused =
      chosen.focus === EThreadFocus.Notice && selectedNotice(chosen) === undefined
        ? { ...chosen, focus: EThreadFocus.Rows, actionIndex: 0 }
        : chosen
    put(focused)
    tracking.handleRepos([
      ...(heldProjects.current ?? []).flatMap((project) => project.repos),
      ...reposOfRows(next.rows),
    ])
    return next
  }, [now, put, tracking])
  rebuildHeld.current = rebuild

  const putRows = useCallback(
    (rows: readonly StreamSessionRow[]) => {
      heldRows.current = rows
      const next = rebuild()

      models.current = new Map(rows.map((row) => [row.sessionId, row.model]))
      setRows(rows)
      argsRef.current.onRows?.(rows)
      resumeTo({ rows, next: next.flatRows })
    },
    [rebuild, resumeTo],
  )

  const write = useRef(putRows)
  write.current = putRows

  const projects: SessionProjectsControl = useSessionProjects({
    held: heldProjects,
    port: () => argsRef.current.projects,
    state: () => held.current,
    listing: () => listing.current,
    rebuild,
    onProblem: (reason) => argsRef.current.onProblem?.(reason),
  })

  const feed = useMemo(
    () =>
      createSessionsFeed({
        follow,
        write: (rows) => write.current(rows),
        onProjectsChanged: projects.handleProjectsChanged,
      }),
    [follow, projects.handleProjectsChanged],
  )

  useEffect(() => feed.retain(), [feed])

  const handlePick = useCallback((row: ThreadRow) => onPick(row), [onPick])

  const closeArchived = useRef<() => void>(() => undefined)
  const archived = useArchivedSessions({
    api: args.archive ?? null,
    projectsOf: projects.projectsOf,
    onProblem: (reason) => argsRef.current.onProblem?.(reason),
    onPick: (row) => {
      closeArchived.current()
      onPick(archivedThreadRowOf(row))
    },
  })
  closeArchived.current = archived.handleClose

  const commits = useProjectCommits({
    api: args.commitsApi ?? null,
    openUrl: (url) => argsRef.current.openUrl?.(url),
    now,
  })

  const handleQuery = useCallback(
    (query: string) => put(withQuery({ state: held.current, query })),
    [put],
  )

  const activateNotice = useCallback(
    (args: { notice: RepoTrackingNotice; action: ENoticeAction }) => {
      if (args.action === ENoticeAction.Install) {
        handleInstallNotice(args.notice.installUrl)
        return
      }
      tracking.dismiss(args.notice.repoFullName)
    },
    [handleInstallNotice, tracking],
  )

  const handleKey = useCallback(
    (key: KeyEvent) => {
      const current = held.current

      if (commits.open) {
        commits.handleKey(key)
        return
      }
      if (archived.handleKey(key)) return

      if (key.ctrl === true && key.name === 'e') {
        if (archived.open) archived.handleClose()
        else archived.handleOpen()
        return
      }

      if (key.ctrl === true && key.name === 'k') {
        const target = archived.open ? archived.commitsTarget() : projects.selectedProject()
        if (target === null) {
          argsRef.current.onProblem?.('pick a conversation in a project first')
          return
        }
        commits.handleOpen({ projectId: target.id, projectName: target.name })
        return
      }

      const step = projectStepOf({ name: key.name, shift: key.shift })
      if (step !== null) {
        projects.moveProject(step)
        return
      }

      const noticeKey = noticeKeyAfter({ state: current, key })
      if (noticeKey !== null) {
        put(noticeKey.state)
        if (noticeKey.activate !== undefined) activateNotice(noticeKey.activate)
        return
      }

      if (key.name === 'up' || key.name === 'down') {
        put(moveSelection({ state: current, delta: key.name === 'up' ? -1 : 1 }))
        return
      }

      if (key.name === 'return') {
        const row = selectedThread(current)
        if (row !== undefined) onPick(row)
      }
    },
    [activateNotice, archived, commits, onPick, projects, put],
  )

  const modelOf = useCallback(
    (sessionId: string): SessionModelChoice | null => models.current.get(sessionId) ?? null,
    [],
  )

  const rowOf = useCallback(
    (sessionId: string): StreamSessionRow | undefined =>
      heldRows.current.find((row) => row.sessionId === sessionId),
    [],
  )

  return {
    state,
    rows,
    rowOf,
    handlePick,
    handleQuery,
    handleKey,
    handleProjectsShown: projects.handleProjectsShown,
    handleTrackingShown,
    handleInstallNotice,
    handleDismissNotice,
    modelOf,
    projectNameOf: projects.projectNameOf,
    archived,
    commits,
  }
}
