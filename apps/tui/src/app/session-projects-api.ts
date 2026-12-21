import type { ApiClient } from '@dltech/atlas-api-router'

import type { ProjectChoice } from '../ui/project-prompt-model'

export type ProjectSaveBody = Parameters<ApiClient['projects']['create']['mutate']>[0]
export type ProjectMoveBody = Parameters<ApiClient['projects']['move']['mutate']>[0]
export type ProjectCommitsQuery = Parameters<
  ApiClient['projectResources']['recentCommits']['query']
>[0]
export type ProjectCommitsReply = Awaited<
  ReturnType<ApiClient['projectResources']['recentCommits']['query']>
>
export type ProjectCommitRow = ProjectCommitsReply['commits'][number]

type ProjectReply = Awaited<ReturnType<ApiClient['projects']['create']['mutate']>>

export type SessionProjectsApi = {
  listProjects(): Promise<readonly ProjectChoice[]>
  createProject(input: ProjectSaveBody): Promise<ProjectChoice>
  moveProject(input: ProjectMoveBody): Promise<readonly ProjectChoice[]>
  recentCommits(input: ProjectCommitsQuery): Promise<ProjectCommitsReply>
}

const reposOf = (project: ProjectReply): readonly string[] =>
  [project.repo, ...project.additionalRepos.map((entry) => entry.repo)].filter(
    (repo): repo is string => repo !== null,
  )

const choiceOf = (project: ProjectReply): ProjectChoice => ({
  id: project.id,
  name: project.name,
  repo: project.repo,
  repos: reposOf(project),
  updatedAt: project.updatedAt,
})

export const sessionProjectsApiOf = (args: {
  api: ApiClient
  guarded: <T>(run: () => Promise<T>) => Promise<T>
}): SessionProjectsApi => ({
  listProjects: async () => {
    const reply = await args.guarded(() => args.api.projects.list.query())
    return reply.map(choiceOf)
  },
  createProject: async (input) =>
    choiceOf(await args.guarded(() => args.api.projects.create.mutate(input))),
  moveProject: async (input) => {
    const reply = await args.guarded(() => args.api.projects.move.mutate(input))
    return reply.map(choiceOf)
  },
  recentCommits: (input) =>
    args.guarded(() => args.api.projectResources.recentCommits.query(input)),
})
