import { repoIdentityOf } from '@dltech/atlas-session-details'

import { EWorkKind, type ISessionEntry, type ISessionPartition } from './session-groups'

const pullRequestReposOf = (entry: ISessionEntry): string[] => [
  ...(entry.work.kind === EWorkKind.PullRequest ? [entry.work.pullRequest.repo] : []),
  ...entry.children.flatMap(pullRequestReposOf),
]

export const drawerReposOf = ({ partition }: { partition: ISessionPartition }): string[] => {
  const groups = [...partition.groups, ...partition.archived]
  const repos = groups.flatMap((group) => [
    ...group.repos,
    ...group.sessions.flatMap(pullRequestReposOf),
  ])
  return [...new Set(repos.map((repo) => repoIdentityOf(repo)))].filter(
    (repo): repo is string => repo !== undefined,
  )
}
