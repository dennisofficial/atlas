import {
  ESessionDisplay,
  EPeerBucket,
  isSessionUnreadOf,
  nestPeers,
  type PeerTreeNode,
  peerBucketOf,
  sessionDisplayOf,
  unreadCountsByProject,
} from '@dltech/atlas-client/stream'
import type { SessionSummary } from '@dltech/atlas-protocol'

export type SessionPullRequest = NonNullable<SessionSummary['pullRequest']>

export const NO_PROJECT_KEY = '__no-project__'
export const NO_PROJECT_NAME = 'No project'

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
  unread: number
  sessions: ISessionEntry[]
}

export interface ISessionPartition {
  groups: IProjectGroup[]
  archived: IProjectGroup[]
}

interface IPlacedProject {
  name: string
  sessions: SessionSummary[]
}

const timeOf = (stamp: string): number => {
  const parsed = Date.parse(stamp)
  return Number.isNaN(parsed) ? 0 : parsed
}

const placementOf = ({
  projectId,
  nameOf,
}: {
  projectId: string | null
  nameOf: ReadonlyMap<string, string>
}): { key: string; name: string } | undefined => {
  const name = projectId === null ? NO_PROJECT_NAME : nameOf.get(projectId)
  return name === undefined ? undefined : { key: projectId ?? NO_PROJECT_KEY, name }
}

const placedOf = ({
  sessions,
  nameOf,
}: {
  sessions: readonly SessionSummary[]
  nameOf: ReadonlyMap<string, string>
}): Map<string, IPlacedProject> => {
  const placed = new Map<string, IPlacedProject>()
  for (const summary of sessions) {
    const placement = placementOf({ projectId: summary.projectId, nameOf })
    if (placement === undefined) continue
    const current = placed.get(placement.key) ?? { name: placement.name, sessions: [] }
    placed.set(placement.key, { ...current, sessions: [...current.sessions, summary] })
  }
  return placed
}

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

const byCreated = (left: SessionSummary, right: SessionSummary): number =>
  timeOf(left.createdAt) - timeOf(right.createdAt)

export const sortSessions = (sessions: readonly ISessionEntry[]): ISessionEntry[] =>
  [...sessions].sort((left, right) => timeOf(left.createdAt) - timeOf(right.createdAt))

export const partitionSessions = ({
  projects,
  sessions,
}: {
  projects: readonly IProjectSummary[]
  sessions: readonly SessionSummary[]
}): ISessionPartition => {
  const nameOf = new Map(projects.map((project) => [project.id, project.name]))
  const placed = placedOf({ sessions, nameOf })
  const unreadOf = activeUnreadCountsOf(sessions)
  const entriesOfBucket: Record<EPeerBucket, Map<string, ISessionEntry[]>> = {
    [EPeerBucket.Active]: new Map(),
    [EPeerBucket.Archived]: new Map(),
  }
  for (const [key, project] of placed) {
    for (const node of nestPeers([...project.sessions].sort(byCreated))) {
      const entries = entriesOfBucket[peerBucketOf({ row: node })]
      entries.set(key, [...(entries.get(key) ?? []), entryOf({ node, projectName: project.name })])
    }
  }
  const groupsOf = (bucket: EPeerBucket): IProjectGroup[] => [
    {
      key: NO_PROJECT_KEY,
      name: NO_PROJECT_NAME,
      projectId: null,
      photoUrl: null,
      unread: unreadOf.get(null) ?? 0,
      sessions: sortSessions(entriesOfBucket[bucket].get(NO_PROJECT_KEY) ?? []),
    },
    ...projects.map((project) => ({
      key: project.id,
      name: project.name,
      projectId: project.id,
      photoUrl: project.photoUrl,
      unread: unreadOf.get(project.id) ?? 0,
      sessions: sortSessions(entriesOfBucket[bucket].get(project.id) ?? []),
    })),
  ]
  const nonEmpty = (group: IProjectGroup) => group.sessions.length > 0
  return {
    groups: groupsOf(EPeerBucket.Active).filter(nonEmpty),
    archived: groupsOf(EPeerBucket.Archived).filter(nonEmpty),
  }
}
