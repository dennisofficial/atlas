import { GROUP_SECTIONS } from './group-sections'
import { PROJECT_SECTIONS } from './project-sections'
import { ESettingsPage } from './settings-pages'

export enum ESettingsScopeKind {
  Personal = 'personal',
  Group = 'group',
  Project = 'project',
}

export type TSettingsScopeRef =
  | { kind: ESettingsScopeKind.Personal }
  | { kind: ESettingsScopeKind.Group; groupId: string }
  | { kind: ESettingsScopeKind.Project; projectId: string }

export type ISettingsLocation = {
  scope: TSettingsScopeRef
  page: string | null
}

const PERSONAL_PAGE_OF_SHARED: Readonly<Record<string, string>> = {
  mcp: ESettingsPage.Integrations,
}
const SHARED_PAGE_OF_PERSONAL: Readonly<Record<string, string>> = {
  [ESettingsPage.Integrations]: 'mcp',
}

const PERSONAL_PATH = /^\/settings(?:\/([^/]+))?(?:\/|$)/
const GROUP_PATH = /^\/groups\/([^/]+)\/settings(?:\/([^/]+))?/
const PROJECT_PATH = /^\/projects\/([^/]+)\/settings(?:\/([^/]+))?/

const decode = (value: string): string => {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

export const settingsScopeBasePath = (scope: TSettingsScopeRef): string => {
  if (scope.kind === ESettingsScopeKind.Group) {
    return `/groups/${encodeURIComponent(scope.groupId)}/settings`
  }
  if (scope.kind === ESettingsScopeKind.Project) {
    return `/projects/${encodeURIComponent(scope.projectId)}/settings`
  }
  return '/settings'
}

export const settingsPageHref = ({
  scope,
  page,
}: {
  scope: TSettingsScopeRef
  page: string
}): string => `${settingsScopeBasePath(scope)}/${page}`

export const settingsLocationOfPath = (pathname: string): ISettingsLocation | null => {
  const group = GROUP_PATH.exec(pathname)
  if (group?.[1] !== undefined) {
    return {
      scope: { kind: ESettingsScopeKind.Group, groupId: decode(group[1]) },
      page: group[2] ?? null,
    }
  }
  const project = PROJECT_PATH.exec(pathname)
  if (project?.[1] !== undefined) {
    return {
      scope: { kind: ESettingsScopeKind.Project, projectId: decode(project[1]) },
      page: project[2] ?? null,
    }
  }
  if (!PERSONAL_PATH.test(pathname)) return null
  return {
    scope: { kind: ESettingsScopeKind.Personal },
    page: PERSONAL_PATH.exec(pathname)?.[1] ?? null,
  }
}

export const settingsPagesOf = (scope: TSettingsScopeRef): readonly string[] => {
  if (scope.kind === ESettingsScopeKind.Group) return GROUP_SECTIONS.map((item) => item.section)
  if (scope.kind === ESettingsScopeKind.Project) return PROJECT_SECTIONS.map((item) => item.section)
  return Object.values(ESettingsPage)
}

export const firstSettingsPageOf = (scope: TSettingsScopeRef): string =>
  scope.kind === ESettingsScopeKind.Personal
    ? ESettingsPage.Account
    : (settingsPagesOf(scope)[0] ?? ESettingsPage.Account)

const sharedPageOf = ({ scope, page }: ISettingsLocation): string | null => {
  if (page === null) return null
  if (scope.kind !== ESettingsScopeKind.Personal) return page
  return SHARED_PAGE_OF_PERSONAL[page] ?? page
}

const pageAt = ({ scope, shared }: { scope: TSettingsScopeRef; shared: string | null }): string => {
  if (shared === null) return firstSettingsPageOf(scope)
  const page =
    scope.kind === ESettingsScopeKind.Personal
      ? (PERSONAL_PAGE_OF_SHARED[shared] ?? shared)
      : shared
  return settingsPagesOf(scope).includes(page) ? page : firstSettingsPageOf(scope)
}

export const settingsHrefAtScope = ({
  from,
  to,
}: {
  from: ISettingsLocation | null
  to: TSettingsScopeRef
}): string =>
  settingsPageHref({
    scope: to,
    page: pageAt({ scope: to, shared: from === null ? null : sharedPageOf(from) }),
  })

export const isSameSettingsScope = ({
  a,
  b,
}: {
  a: TSettingsScopeRef
  b: TSettingsScopeRef
}): boolean => {
  if (a.kind === ESettingsScopeKind.Group && b.kind === ESettingsScopeKind.Group) {
    return a.groupId === b.groupId
  }
  if (a.kind === ESettingsScopeKind.Project && b.kind === ESettingsScopeKind.Project) {
    return a.projectId === b.projectId
  }
  return a.kind === b.kind && a.kind === ESettingsScopeKind.Personal
}
