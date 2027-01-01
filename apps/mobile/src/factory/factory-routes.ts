import type { Href } from 'expo-router'

type TProject = { projectId: string }
type TJob = { projectId: string; routineId: string }

export const factoryProjectRouteOf = ({ projectId }: TProject): Href => ({
  pathname: '/factory/[projectId]',
  params: { projectId },
})

export const factoryJobRouteOf = ({ projectId, routineId }: TJob): Href => ({
  pathname: '/factory/[projectId]/job/[routineId]',
  params: { projectId, routineId },
})

export const factoryRunsRouteOf = ({ projectId }: TProject): Href => ({
  pathname: '/factory/[projectId]/runs',
  params: { projectId },
})

export const factoryPromptRouteOf = ({ projectId, routineId }: TJob): Href => ({
  pathname: '/factory/[projectId]/prompt/[routineId]',
  params: { projectId, routineId },
})

export const factorySettingsRouteOf = ({ projectId }: TProject): Href => ({
  pathname: '/factory-settings',
  params: { projectId },
})

export const factoryJobFormRouteOf = ({ projectId, routineId }: TJob): Href => ({
  pathname: '/factory-job-form',
  params: { projectId, routineId },
})
