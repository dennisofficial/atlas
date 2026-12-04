import type { Href } from 'expo-router'

export const newSessionRouteOf = (projectId: string): Href => ({
  pathname: '/new',
  params: { project: projectId },
})

export const projectSettingsRouteOf = (projectId: string): Href => ({
  pathname: '/project-settings/[projectId]',
  params: { projectId },
})
