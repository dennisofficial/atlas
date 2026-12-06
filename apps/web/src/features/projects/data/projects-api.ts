import type { Project, ProjectMove } from '@dltech/atlas-wire/web'

import { api, cloudCall } from '@/lib/api-client'

export const fetchProjects = () => cloudCall(api.projects.list.query())

export const moveProject = (move: ProjectMove): Promise<Project[]> =>
  cloudCall(api.projects.move.mutate(move))

export const setProjectPhoto = (args: { projectId: string; data: string }): Promise<Project> =>
  cloudCall(api.projects.setPhoto.mutate(args))

export const removeProjectPhoto = (projectId: string): Promise<Project> =>
  cloudCall(api.projects.removePhoto.mutate({ projectId }))
