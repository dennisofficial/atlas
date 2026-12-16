import { type PeerTreeNode, sidebarGroupsOf } from '@dltech/atlas-client/stream'
import type { SessionSummary } from '@dltech/atlas-protocol'
import type { WireThread } from '@dltech/atlas-wire/web'

import { rowPullRequestEntryOf } from '@dltech/atlas-session-details'

import type { ProjectThreads, ShellSessionNode } from './thread-partition'
import type { RowView } from './row-status'

export const sessionHref = (sessionId: string): string =>
  `/sessions/${encodeURIComponent(sessionId)}`

const rowViewOf = (summary: SessionSummary): RowView => ({
  status: summary.status?.state,
  power: summary.power,
  branch: summary.primaryBranch ?? undefined,
  model: summary.model.ref,
  routineId: summary.routineId ?? undefined,
  lastAssistantSeq: summary.lastAssistantSeq ?? 0,
  readSeq: summary.readSeq ?? null,
  pullRequest:
    summary.pullRequest === null || summary.pullRequest === undefined
      ? undefined
      : rowPullRequestEntryOf(summary.pullRequest),
})

export function rowOf(summary: SessionSummary): ShellSessionNode {
  const mainThread: WireThread = {
    id: summary.sessionId,
    sessionId: summary.sessionId,
    ...(summary.title === null ? {} : { title: summary.title }),
    head: 0,
    createdAt: summary.createdAt,
    updatedAt: summary.updatedAt,
    archivedAt: summary.archivedAt,
    workspace: null,
    repo: null,
    projectId: summary.projectId,
  }
  return {
    id: summary.sessionId,
    mainThread,
    teammates: [],
    naming: summary.naming,
    view: rowViewOf(summary),
    ...(summary.spawnedBy === null || summary.spawnedBy === undefined
      ? {}
      : { spawnedBy: summary.spawnedBy }),
    nested: summary.nested ?? true,
  }
}

const shellNodeOf = (node: PeerTreeNode<SessionSummary>): ShellSessionNode => ({
  ...rowOf(node),
  teammates: node.children.map(shellNodeOf),
})

export function mergeSessions(args: {
  entries: ProjectThreads[]
  sessions: readonly SessionSummary[]
}): ProjectThreads[] {
  if (args.sessions.length === 0) return args.entries
  const projects = args.entries.flatMap((entry) => (entry.project === null ? [] : [entry.project]))
  const byProject = new Map<string | null, ShellSessionNode[]>()
  for (const group of sidebarGroupsOf({ projects, sessions: args.sessions }))
    byProject.set(group.project?.id ?? null, group.sessions.map(shellNodeOf))
  return args.entries.map((entry) => {
    const rows = byProject.get(entry.project?.id ?? null) ?? []
    return rows.length === 0 ? entry : { ...entry, sessions: [...entry.sessions, ...rows] }
  })
}
