import type { ApiClient } from '@dltech/atlas-api-router'
import type { SessionSummary } from '@dltech/atlas-protocol'

import type { IProjectSummary } from './session-groups'
import { listSessions } from './list-sessions'

export type LoadedSessions = {
  projects: readonly IProjectSummary[]
  sessions: readonly SessionSummary[]
}

export const loadProjects = async (args: {
  api: ApiClient
}): Promise<readonly IProjectSummary[]> => {
  const projects = await args.api.projects.list.query()
  return projects.map(({ id, name, createdAt, photoUrl, repo, additionalRepos }) => ({
    id,
    name,
    createdAt,
    photoUrl: photoUrl ?? null,
    repo: repo ?? null,
    additionalRepos: additionalRepos.map((additional) => additional.repo),
  }))
}

export const loadSessions = async (args: { api: ApiClient }): Promise<LoadedSessions> => {
  const [projects, sessions] = await Promise.all([
    loadProjects({ api: args.api }),
    listSessions({ api: args.api }),
  ])
  return { projects, sessions }
}
