import {
  ESessionDisplay,
  isSessionUnreadOf,
  sessionDisplayOf,
  unreadCountsByProject,
} from '@dltech/atlas-client/stream'
import type { StreamSessionRow } from '@dltech/atlas-protocol'

import type { ThreadGroup, ThreadRow } from '../ui/threads-model'
import { sessionRowsOf } from './session-rows'

export const NO_PROJECT_LABEL = 'No project'

const NO_PROJECT_KEY = 'no-project'

export type SessionProject = { id: string; name: string }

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

const bucketsOf = (args: {
  rows: readonly ThreadRow[]
  projectOf: ReadonlyMap<string, string | null>
}): Map<string | null, ThreadRow[]> => {
  const buckets = new Map<string | null, ThreadRow[]>()
  for (const row of args.rows) {
    const projectId = args.projectOf.get(row.threadId) ?? null
    const bucket = buckets.get(projectId) ?? []
    bucket.push(row)
    buckets.set(projectId, bucket)
  }
  return buckets
}

export const sessionListingOf = (args: {
  rows: readonly StreamSessionRow[]
  projects: readonly SessionProject[] | null
  now: number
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

  const known = new Set(args.projects.map((project) => project.id))
  const placed = args.rows.map((row) => ({
    ...row,
    projectId: row.projectId !== null && known.has(row.projectId) ? row.projectId : null,
  }))
  const unread = unreadCountsByProject({
    sessions: placed,
    isUnread: isRowUnread,
    isWaitingForOperator: isRowWaiting,
  })
  const projectOf = new Map(placed.map((row) => [row.sessionId, row.projectId]))
  const buckets = bucketsOf({ rows: flatRows, projectOf })

  const order: { id: string | null; label: string }[] = [
    { id: null, label: NO_PROJECT_LABEL },
    ...args.projects.map((project) => ({ id: project.id, label: project.name })),
  ]

  const rows: ThreadRow[] = []
  const groups: ThreadGroup[] = []
  const shownProjectIds: string[] = []
  for (const entry of order) {
    const members = buckets.get(entry.id) ?? []
    const first = members[0]
    if (first === undefined) continue
    groups.push({
      key: entry.id ?? NO_PROJECT_KEY,
      label: entry.label,
      unreadCount: unread.get(entry.id) ?? 0,
      rowCount: members.length,
      firstThreadId: first.threadId,
    })
    if (entry.id !== null) shownProjectIds.push(entry.id)
    rows.push(...members)
  }

  return { rows, flatRows, groups, shownProjectIds, projectOf }
}
