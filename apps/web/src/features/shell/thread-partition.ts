import {
  EPeerBucket,
  NO_PROJECT_KEY,
  NO_PROJECT_NAME,
  peerBucketOf,
  sortSidebarSessions,
} from '@dltech/atlas-client/stream'
import type {
  Project,
  SessionBucketCounts,
  WireSessionNode,
  WireThread,
} from '@dltech/atlas-wire/web'

import type { RowView } from './row-status'

export type SessionNode = WireSessionNode

export { EPeerBucket as EThreadBucket } from '@dltech/atlas-client/stream'
export { NO_PROJECT_KEY, NO_PROJECT_NAME }

export type ShellSessionNode = SessionNode & {
  naming?: boolean
  view?: RowView
  spawnedBy?: string
  nested?: boolean
}

export interface ProjectThreads {
  project: Project | null
  sessions: ShellSessionNode[]
}

export interface ShellThreads {
  entries: ProjectThreads[]
  counts: SessionBucketCounts | null
}

export const projectKeyOf = (project: Project | null): string => project?.id ?? NO_PROJECT_KEY

export const projectNameOf = (project: Project | null): string => project?.name ?? NO_PROJECT_NAME

export interface ThreadPartition {
  groups: ProjectThreads[]
  archived: ProjectThreads[]
}

export const bucketOf = (args: { thread: WireThread }): EPeerBucket =>
  peerBucketOf({ row: args.thread })

export function sortSessions(sessions: readonly SessionNode[]): SessionNode[] {
  return sortSidebarSessions({ sessions, threadOf: (session) => session.mainThread })
}

const withSessions = (entries: ProjectThreads[]): ProjectThreads[] =>
  entries.filter((entry) => entry.sessions.length > 0)

const noProjectFirst = (entries: readonly ProjectThreads[]): ProjectThreads[] => [
  ...entries.filter((entry) => entry.project === null),
  ...entries.filter((entry) => entry.project !== null),
]

export function partitionThreads(args: { entries: readonly ProjectThreads[] }): ThreadPartition {
  const groups: ProjectThreads[] = []
  const archived: ProjectThreads[] = []
  for (const entry of noProjectFirst(args.entries)) {
    const { project, sessions } = entry
    const byBucket: Record<EPeerBucket, SessionNode[]> = {
      [EPeerBucket.Active]: [],
      [EPeerBucket.Archived]: [],
    }
    for (const session of sortSessions(sessions)) {
      byBucket[bucketOf({ thread: session.mainThread })].push(session)
    }
    groups.push({ project, sessions: byBucket[EPeerBucket.Active] })
    archived.push({ project, sessions: byBucket[EPeerBucket.Archived] })
  }
  return { groups: withSessions(groups), archived: withSessions(archived) }
}

export const countThreads = (entries: readonly ProjectThreads[]): number =>
  entries.reduce((total, entry) => total + entry.sessions.length, 0)

export function mainThreadsOf(sessions: readonly SessionNode[]): WireThread[] {
  return sessions.flatMap((session) => [session.mainThread, ...mainThreadsOf(session.teammates)])
}

export const hasThread = (args: {
  entries: readonly ProjectThreads[]
  threadId: string
}): boolean =>
  args.entries.some((entry) =>
    mainThreadsOf(entry.sessions).some((thread) => thread.id === args.threadId),
  )

export function descendantsOfThread(args: {
  entries: readonly ProjectThreads[]
  threadId: string
}): WireThread[] {
  const find = (sessions: readonly SessionNode[]): SessionNode | undefined => {
    for (const session of sessions) {
      if (session.mainThread.id === args.threadId) return session
      const nested = find(session.teammates)
      if (nested !== undefined) return nested
    }
    return undefined
  }
  const node = find(args.entries.flatMap((entry) => entry.sessions))
  return node === undefined ? [] : mainThreadsOf(node.teammates)
}
