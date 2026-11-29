import { ESettingsScopeKind, isSameSettingsScope, type TSettingsScopeRef } from './scope-navigation'

export type IScopeDirectoryGroup = { id: string; name: string }
export type IScopeDirectoryProject = { id: string; name: string; groupId: string | null }

export type IScopeEntry = {
  scope: TSettingsScopeRef
  name: string
  caption: string
  detail: string
}

export type IScopeDirectory = {
  personal: IScopeEntry
  groups: IScopeEntry[]
  projects: IScopeEntry[]
}

const PERSONAL_CAPTION = 'Personal settings'
const NO_GROUP = 'No group'

const countLabel = (count: number): string =>
  `${String(count)} ${count === 1 ? 'project' : 'projects'}`

export const scopeDirectoryOf = ({
  userName,
  groups,
  projects,
}: {
  userName: string
  groups: readonly IScopeDirectoryGroup[]
  projects: readonly IScopeDirectoryProject[]
}): IScopeDirectory => {
  const groupName = new Map(groups.map((group) => [group.id, group.name]))
  return {
    personal: {
      scope: { kind: ESettingsScopeKind.Personal },
      name: userName,
      caption: PERSONAL_CAPTION,
      detail: PERSONAL_CAPTION,
    },
    groups: groups.map((group) => {
      const count = projects.filter((project) => project.groupId === group.id).length
      return {
        scope: { kind: ESettingsScopeKind.Group, groupId: group.id },
        name: group.name,
        caption: `Group, ${countLabel(count)}`,
        detail: countLabel(count),
      }
    }),
    projects: projects.map((project) => {
      const parent = project.groupId === null ? undefined : groupName.get(project.groupId)
      return {
        scope: { kind: ESettingsScopeKind.Project, projectId: project.id },
        name: project.name,
        caption: parent === undefined ? 'Project, no group' : `Project in ${parent}`,
        detail: parent ?? NO_GROUP,
      }
    }),
  }
}

export const entryOfScope = ({
  directory,
  scope,
}: {
  directory: IScopeDirectory
  scope: TSettingsScopeRef
}): IScopeEntry | null =>
  [directory.personal, ...directory.groups, ...directory.projects].find((entry) =>
    isSameSettingsScope({ a: entry.scope, b: scope }),
  ) ?? null

export type IBreadcrumbCrumb = { label: string; scope: TSettingsScopeRef }

export const breadcrumbOf = ({
  directory,
  scope,
  projects,
}: {
  directory: IScopeDirectory
  scope: TSettingsScopeRef
  projects: readonly IScopeDirectoryProject[]
}): IBreadcrumbCrumb[] => {
  const personal = { label: 'Personal', scope: directory.personal.scope }
  if (scope.kind === ESettingsScopeKind.Personal) return [personal]
  if (scope.kind === ESettingsScopeKind.Group) {
    const group = entryOfScope({ directory, scope })
    return group === null ? [personal] : [personal, { label: group.name, scope }]
  }
  const project = entryOfScope({ directory, scope })
  if (project === null) return [personal]
  const groupId = projects.find((entry) => entry.id === scope.projectId)?.groupId ?? null
  const group =
    groupId === null
      ? null
      : entryOfScope({ directory, scope: { kind: ESettingsScopeKind.Group, groupId } })
  return group === null
    ? [personal, { label: project.name, scope }]
    : [personal, { label: group.name, scope: group.scope }, { label: project.name, scope }]
}

const matchesScopeQuery = ({ entry, needle }: { entry: IScopeEntry; needle: string }): boolean =>
  entry.name.toLowerCase().includes(needle) || entry.detail.toLowerCase().includes(needle)

export const filterScopeDirectory = ({
  directory,
  query,
}: {
  directory: IScopeDirectory
  query: string
}): IScopeDirectory => {
  const needle = query.trim().toLowerCase()
  if (!needle) return directory
  return {
    personal: directory.personal,
    groups: directory.groups.filter((entry) => matchesScopeQuery({ entry, needle })),
    projects: directory.projects.filter((entry) => matchesScopeQuery({ entry, needle })),
  }
}
