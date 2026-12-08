import { unreadCountsByProject, type ProjectUnreadRow } from '@dltech/atlas-client/stream'

import { isSessionUnread, isSessionWaiting, type RowView } from './row-status'
import type { ProjectThreads, ShellSessionNode } from './thread-partition'

type UnreadRow = ProjectUnreadRow & { view: RowView | undefined }

const rowsOf = (args: {
  sessions: readonly ShellSessionNode[]
  spawnedBy: string | null
}): UnreadRow[] =>
  args.sessions.flatMap((session) => [
    {
      sessionId: session.mainThread.id,
      spawnedBy: session.spawnedBy ?? args.spawnedBy,
      nested: session.nested,
      archivedAt: session.mainThread.archivedAt,
      projectId: session.mainThread.projectId ?? null,
      view: session.view,
    },
    ...rowsOf({ sessions: session.teammates, spawnedBy: session.mainThread.id }),
  ])

export function unreadByProjectOf(args: {
  groups: readonly ProjectThreads[]
  activeThreadId: string | null
}): Map<string | null, number> {
  const sessions = args.groups.flatMap((group) =>
    rowsOf({ sessions: group.sessions, spawnedBy: null }),
  )
  return unreadCountsByProject({
    sessions,
    isUnread: (row) =>
      row.view !== undefined &&
      isSessionUnread({ view: row.view, active: row.sessionId === args.activeThreadId }),
    isWaitingForOperator: (row) => row.view !== undefined && isSessionWaiting(row.view),
  })
}
