import type { Project, WireSessionNode, WireThread } from '@dltech/atlas-wire/web'

import type { ProjectThreads } from './thread-partition'

const threadReposOf = (thread: WireThread): string[] => [
  ...(thread.repo === null || thread.repo === undefined ? [] : [thread.repo]),
  ...(thread.pullRequests ?? []).map((pullRequest) => pullRequest.repo),
]

const sessionReposOf = (session: WireSessionNode): string[] =>
  [session, ...session.teammates].flatMap((node) => threadReposOf(node.mainThread))

export const projectReposOf = (project: Project | null): string[] =>
  project === null
    ? []
    : [
        ...(project.repo === null ? [] : [project.repo]),
        ...project.additionalRepos.map((repo) => repo.repo),
      ]

export const sidebarReposOf = (entries: readonly ProjectThreads[]): string[] =>
  entries.flatMap((entry) => [
    ...projectReposOf(entry.project),
    ...entry.sessions.flatMap(sessionReposOf),
  ])
