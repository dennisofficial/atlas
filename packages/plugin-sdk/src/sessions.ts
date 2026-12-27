import type { SessionStatus, SpawnFile } from '@dltech/atlas-core'

export type SessionProject = { projectId: string; name: string | null }

export type SessionBrief = {
  sessionId: string
  title: string | null
  project: SessionProject | null
  spawnedBy: string | null
  nested: boolean
  archivedAt: string | null
  current: boolean
  status: SessionStatus | null
}

export type SessionRoster = {
  project: SessionProject | null
  projects: readonly SessionProject[]
  sessions: readonly SessionBrief[]
}

export type SpawnedSession = { sessionId: string; mainThreadId: string }

export type SessionArchive =
  | { archived: true; already: boolean; title: string | null }
  | { refused: string }

export type PodSessions = {
  spawn(args: {
    title?: string | undefined
    brief?: string | undefined
    nested?: boolean | undefined
    files?: readonly SpawnFile[] | undefined
    projectId?: string | undefined
  }): Promise<SpawnedSession>
  list(args: { allProjects: boolean; includeArchived: boolean }): Promise<SessionRoster>
  teammates(): Promise<readonly SessionBrief[]>
  archive(args: { sessionId: string }): Promise<SessionArchive>
  rename(args: { title: string }): Promise<void>
}

export const EMPTY_SESSIONS: PodSessions = Object.freeze({
  spawn: async () => {
    throw new Error('this session cannot spawn sessions')
  },
  list: async () => ({ project: null, projects: [], sessions: [] }),
  teammates: async () => [],
  archive: async () => ({ refused: 'this session cannot archive sessions' }),
  rename: async () => {
    throw new Error('this session cannot be renamed')
  },
})
