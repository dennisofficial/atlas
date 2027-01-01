import type { GithubAppPermissions } from './github-app-client'

enum EGithubPermissionLevel {
  Read = 'read',
  Write = 'write',
}

const PUBLISHING_PERMISSIONS: Readonly<Record<string, EGithubPermissionLevel>> = {
  contents: EGithubPermissionLevel.Write,
  pull_requests: EGithubPermissionLevel.Write,
  issues: EGithubPermissionLevel.Write,
  metadata: EGithubPermissionLevel.Read,
  checks: EGithubPermissionLevel.Read,
  statuses: EGithubPermissionLevel.Read,
  actions: EGithubPermissionLevel.Read,
  workflows: EGithubPermissionLevel.Write,
}

const REQUIRED_TO_PUBLISH = ['contents', 'pull_requests'] as const

export const missingPublishingPermissionOf = (
  installed: GithubAppPermissions,
): string | undefined =>
  REQUIRED_TO_PUBLISH.find((name) => installed[name] !== EGithubPermissionLevel.Write)

export const publishingPermissionsOf = (installed: GithubAppPermissions): GithubAppPermissions =>
  Object.fromEntries(
    Object.entries(PUBLISHING_PERMISSIONS).flatMap(([name, wanted]) => {
      const held = installed[name]
      if (held === undefined) return []
      const level = held === EGithubPermissionLevel.Read ? EGithubPermissionLevel.Read : wanted
      return [[name, level]]
    }),
  )
