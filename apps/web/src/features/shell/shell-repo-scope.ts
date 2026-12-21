import type { Project, WireThread } from '@dltech/atlas-wire/web'

import type { ProjectThreads, ShellSessionNode } from './thread-partition'

const threadReposOf = (thread: WireThread): string[] => [
  ...(thread.repo === null || thread.repo === undefined ? [] : [thread.repo]),
  ...(thread.pullRequests ?? []).map((pullRequest) => pullRequest.repo),
]

const sessionReposOf = (session: ShellSessionNode): string[] => [
  ...threadReposOf(session.mainThread),
  ...(session.view?.pullRequest === undefined ? [] : [session.view.pullRequest.repo]),
  ...session.teammates.flatMap(sessionReposOf),
]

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
