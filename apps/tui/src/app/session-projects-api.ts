import type { ApiClient } from '@dltech/atlas-api-router'

import type { ProjectChoice } from '../ui/project-prompt-model'

export type ProjectSaveBody = Parameters<ApiClient['projects']['create']['mutate']>[0]
export type ProjectMoveBody = Parameters<ApiClient['projects']['move']['mutate']>[0]

type ProjectReply = Awaited<ReturnType<ApiClient['projects']['create']['mutate']>>

export type SessionProjectsApi = {
  listProjects(): Promise<readonly ProjectChoice[]>
  createProject(input: ProjectSaveBody): Promise<ProjectChoice>
  moveProject(input: ProjectMoveBody): Promise<readonly ProjectChoice[]>
}

const choiceOf = (project: ProjectReply): ProjectChoice => ({
  id: project.id,
  name: project.name,
  repo: project.repo,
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
})
