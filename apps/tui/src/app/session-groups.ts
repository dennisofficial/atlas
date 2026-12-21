import {
  ESessionDisplay,
  isSessionUnreadOf,
  NO_PROJECT_KEY,
  NO_PROJECT_NAME,
  sessionDisplayOf,
  sidebarGroupsOf,
  unreadCountsByProject,
} from '@dltech/atlas-client/stream'
import type { StreamSessionRow } from '@dltech/atlas-protocol'

import type { ThreadGroup, ThreadRow } from '../ui/threads-model'
import { pollingNoticeOf, type RepoTrackingLookup } from '../ui/thread-polling'
import { isListedSessionRow, sessionRowOf, sessionRowsOf } from './session-rows'

export type SessionProject = { id: string; name: string; repos: readonly string[] }

export type SessionListing = {
  rows: readonly ThreadRow[]
  flatRows: readonly ThreadRow[]
  groups: readonly ThreadGroup[] | undefined
  shownProjectIds: readonly string[]
  projectOf: ReadonlyMap<string, string | null>
}

const rowDisplayOf = (row: StreamSessionRow) =>
  sessionDisplayOf({
    state: row.status?.state,
    power: row.power === undefined ? undefined : { phase: row.power.phase },
  })

const isRowUnread = (row: StreamSessionRow): boolean =>
  isSessionUnreadOf({
    display: rowDisplayOf(row),
    lastAssistantSeq: row.lastAssistantSeq ?? 0,
    readSeq: row.readSeq ?? null,
  })

const isRowWaiting = (row: StreamSessionRow): boolean =>
  rowDisplayOf(row) === ESessionDisplay.WaitingForYou

const placedIn = (args: {
  rows: readonly StreamSessionRow[]
  projects: readonly SessionProject[]
}): readonly StreamSessionRow[] => {
  const known = new Set(args.projects.map((project) => project.id))
  return args.rows.map((row) => ({
    ...row,
    projectId: row.projectId !== null && known.has(row.projectId) ? row.projectId : null,
  }))
}

export const sessionListingOf = (args: {
  rows: readonly StreamSessionRow[]
  projects: readonly SessionProject[] | null
  now: number
  tracking?: RepoTrackingLookup | undefined
}): SessionListing => {
  const flatRows = sessionRowsOf({ rows: args.rows, now: args.now, activeSessionId: null })
  if (args.projects === null)
    return {
      rows: flatRows,
      flatRows,
      groups: undefined,
      shownProjectIds: [],
      projectOf: new Map(),
    }

  const placed = placedIn({ rows: args.rows, projects: args.projects })
  const unread = unreadCountsByProject({
    sessions: placed,
    isUnread: isRowUnread,
    isWaitingForOperator: isRowWaiting,
  })
  const projectOf = new Map(placed.map((row) => [row.sessionId, row.projectId]))
  const grouped = sidebarGroupsOf({
    projects: args.projects,
    sessions: placed.filter(isListedSessionRow),
  })

  const tracking = args.tracking
  const rows: ThreadRow[] = []
  const groups: ThreadGroup[] = []
  const shownProjectIds: string[] = []
  for (const entry of grouped) {
    const first = entry.sessions[0]
    if (first === undefined) continue
    const key = entry.project?.id ?? NO_PROJECT_KEY
    const repos = entry.project?.repos ?? []
    const notice = tracking === undefined ? undefined : pollingNoticeOf({ repos, tracking })
    groups.push({
      key,
      label: entry.project?.name ?? NO_PROJECT_NAME,
      unreadCount: unread.get(entry.project?.id ?? null) ?? 0,
      rowCount: entry.sessions.length,
      firstThreadId: first.sessionId,
      repos,
      ...(notice === undefined ? {} : { notice }),
    })
    if (entry.project !== null) shownProjectIds.push(entry.project.id)
    for (const node of entry.sessions)
      rows.push({ ...sessionRowOf({ row: node, activeSessionId: null }), groupKey: key })
  }

  return { rows, flatRows, groups, shownProjectIds, projectOf }
}
