export const factoryHref = '/factory'

export const factoryProjectHref = (projectId: string): string =>
  `${factoryHref}/${encodeURIComponent(projectId)}`

export const factorySettingsHref = (projectId: string): string =>
  `${factoryProjectHref(projectId)}/settings`

export const projectRepositoriesHref = (projectId: string): string =>
  `/projects/${encodeURIComponent(projectId)}/settings/overview`

export const factoryJobHref = (args: { projectId: string; routineId: string }): string =>
  `${factoryProjectHref(args.projectId)}/jobs/${encodeURIComponent(args.routineId)}`
