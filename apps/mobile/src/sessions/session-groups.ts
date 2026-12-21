import {
  ESessionDisplay,
  EPeerBucket,
  isSessionUnreadOf,
  NO_PROJECT_KEY,
  NO_PROJECT_NAME,
  nestPeers,
  type PeerTreeNode,
  peerBucketOf,
  sessionDisplayOf,
  sidebarGroupsOf,
  unreadCountsByProject,
} from '@dltech/atlas-client/stream'
import type { SessionSummary } from '@dltech/atlas-protocol'

export type SessionPullRequest = NonNullable<SessionSummary['pullRequest']>

export enum EWorkKind {
  PullRequest = 'pull-request',
  Branch = 'branch',
}

export type SessionWork =
  | { kind: EWorkKind.PullRequest; pullRequest: SessionPullRequest }
  | { kind: EWorkKind.Branch; branch: string | null }

export interface IProjectSummary {
  id: string
  name: string
  createdAt: string
  photoUrl: string | null
  repo: string | null
  additionalRepos: readonly string[]
}

export interface ISessionEntry {
  id: string
  name: string | null
  title: string
  projectName: string
  createdAt: string
  updatedAt: string
  archivedAt: string | null
  status: ESessionDisplay | undefined
  unread: boolean
  routine: boolean
  model: string | null
  branch: string | null
  work: SessionWork
  children: ISessionEntry[]
}

export interface IProjectGroup {
  key: string
  name: string
  projectId: string | null
  photoUrl: string | null
  repos: readonly string[]
  unread: number
  sessions: ISessionEntry[]
}

export interface ISessionPartition {
  groups: IProjectGroup[]
  archived: IProjectGroup[]
}

export const projectReposOf = (
  project: Pick<IProjectSummary, 'repo' | 'additionalRepos'> | undefined,
): string[] =>
  project === undefined
    ? []
    : [...(project.repo === null ? [] : [project.repo]), ...project.additionalRepos]

export const sessionWorkOf = (
  summary: Pick<SessionSummary, 'pullRequest' | 'primaryBranch'>,
): SessionWork => {
  const pullRequest = summary.pullRequest
  if (pullRequest !== null && pullRequest !== undefined) {
    return { kind: EWorkKind.PullRequest, pullRequest }
  }
  return { kind: EWorkKind.Branch, branch: summary.primaryBranch ?? null }
}

const summaryDisplayOf = (summary: SessionSummary) =>
  sessionDisplayOf({ state: summary.status?.state, power: summary.power })

const isSummaryUnread = (summary: SessionSummary): boolean =>
  isSessionUnreadOf({
    display: summaryDisplayOf(summary),
    lastAssistantSeq: summary.lastAssistantSeq ?? 0,
    readSeq: summary.readSeq ?? null,
  })

const isSummaryWaiting = (summary: SessionSummary): boolean =>
  summaryDisplayOf(summary) === ESessionDisplay.WaitingForYou

const treeRowsOf = (node: PeerTreeNode<SessionSummary>): SessionSummary[] => {
  const { children, ...summary } = node
  return [summary, ...children.flatMap(treeRowsOf)]
}

export const activeUnreadCountsOf = (
  sessions: readonly SessionSummary[],
): Map<string | null, number> =>
  unreadCountsByProject({
    sessions: nestPeers(sessions)
      .filter((root) => peerBucketOf({ row: root }) === EPeerBucket.Active)
      .flatMap(treeRowsOf),
    isUnread: isSummaryUnread,
    isWaitingForOperator: isSummaryWaiting,
  })

const entryOf = ({
  node,
  projectName,
}: {
  node: PeerTreeNode<SessionSummary>
  projectName: string
}): ISessionEntry => {
  const { children, ...summary } = node
  const display = sessionDisplayOf({
    state: summary.status?.state,
    power: summary.power,
  })
  return {
    id: summary.sessionId,
    name: summary.title,
    title: summary.title === null || summary.title.length === 0 ? 'Untitled' : summary.title,
    projectName,
    createdAt: summary.createdAt,
    updatedAt: summary.updatedAt,
    archivedAt: summary.archivedAt,
    status: display,
    unread: isSessionUnreadOf({
      display,
      lastAssistantSeq: summary.lastAssistantSeq ?? 0,
      readSeq: summary.readSeq ?? null,
    }),
    routine: summary.routineId !== null && summary.routineId !== undefined,
    model: summary.model.ref === '' ? null : summary.model.ref,
    branch: summary.primaryBranch ?? null,
    work: sessionWorkOf(summary),
    children: children.map((child) => entryOf({ node: child, projectName })),
  }
}

export const partitionSessions = ({
  projects,
  sessions,
}: {
  projects: readonly IProjectSummary[]
  sessions: readonly SessionSummary[]
}): ISessionPartition => {
  const unreadOf = activeUnreadCountsOf(sessions)
  const ordered = sidebarGroupsOf({ projects, sessions })
  const groupsOf = (bucket: EPeerBucket): IProjectGroup[] =>
    ordered.flatMap(({ project, sessions: nodes }) => {
      const members = nodes
        .filter((node) => peerBucketOf({ row: node }) === bucket)
        .map((node) => entryOf({ node, projectName: project?.name ?? NO_PROJECT_NAME }))
      if (members.length === 0) return []
      return [
        {
          key: project?.id ?? NO_PROJECT_KEY,
          name: project?.name ?? NO_PROJECT_NAME,
          projectId: project?.id ?? null,
          photoUrl: project?.photoUrl ?? null,
          repos: projectReposOf(project ?? undefined),
          unread: unreadOf.get(project?.id ?? null) ?? 0,
          sessions: members,
        },
      ]
    })
  return {
    groups: groupsOf(EPeerBucket.Active),
    archived: groupsOf(EPeerBucket.Archived),
  }
}
