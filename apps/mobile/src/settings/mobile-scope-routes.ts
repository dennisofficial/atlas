import {
  type ISettingsLocation,
  ESettingsScopeKind,
  settingsHrefAtScope,
  settingsLocationOfPath,
  type TSettingsScopeRef,
} from '@dltech/atlas-client/settings'
import type { Href } from 'expo-router'

import {
  IOS_GROUP_SECTION_ROUTES,
  IOS_PROJECT_SECTION_ROUTES,
  IOS_SETTINGS_ROUTES,
} from './settings-routes'

const PERSONAL_HUB: Href = '/settings'
const PERSONAL_BASE = '/settings'
const GROUP_BASE = '/group-settings'
const PROJECT_BASE = '/project-settings'

export const mobileScopeHubOf = (scope: TSettingsScopeRef): Href => {
  if (scope.kind === ESettingsScopeKind.Group) {
    return `${GROUP_BASE}/${encodeURIComponent(scope.groupId)}`
  }
  if (scope.kind === ESettingsScopeKind.Project) {
    return `${PROJECT_BASE}/${encodeURIComponent(scope.projectId)}`
  }
  return PERSONAL_HUB
}

export const mobileHrefOfLocation = ({ scope, page }: ISettingsLocation): Href => {
  if (page === null) return mobileScopeHubOf(scope)
  if (scope.kind === ESettingsScopeKind.Group) {
    const route = Object.entries(IOS_GROUP_SECTION_ROUTES).find(([section]) => section === page)
    return route === undefined ? mobileScopeHubOf(scope) : route[1]({ id: scope.groupId })
  }
  if (scope.kind === ESettingsScopeKind.Project) {
    const route = Object.entries(IOS_PROJECT_SECTION_ROUTES).find(([section]) => section === page)
    return route === undefined ? mobileScopeHubOf(scope) : route[1]({ id: scope.projectId })
  }
  const href = Object.entries(IOS_SETTINGS_ROUTES).find(([key]) => key === page)
  return href === undefined ? PERSONAL_HUB : href[1]
}

const segmentsOf = ({ pathname, base }: { pathname: string; base: string }): string[] | null => {
  if (pathname !== base && !pathname.startsWith(`${base}/`)) return null
  return pathname
    .slice(base.length)
    .split('/')
    .filter((segment) => segment !== '')
}

const decode = (value: string): string => {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

const personalPageOfSegment = (segment: string): string | null =>
  Object.entries(IOS_SETTINGS_ROUTES).find(
    ([, href]) => href === `${PERSONAL_BASE}/${segment}`,
  )?.[0] ?? null

const scopedPageOf = ({
  segment,
  routes,
}: {
  segment: string | undefined
  routes: Record<string, unknown>
}): string | null | undefined => {
  if (segment === undefined) return null
  return routes[segment] === undefined ? undefined : segment
}

export const settingsLocationOfMobilePath = (pathname: string): ISettingsLocation | null => {
  const group = segmentsOf({ pathname, base: GROUP_BASE })
  if (group !== null) {
    const [id, segment, ...rest] = group
    if (id === undefined || rest.length > 0) return null
    const page = scopedPageOf({ segment, routes: IOS_GROUP_SECTION_ROUTES })
    if (page === undefined) return null
    return { scope: { kind: ESettingsScopeKind.Group, groupId: decode(id) }, page }
  }
  const project = segmentsOf({ pathname, base: PROJECT_BASE })
  if (project !== null) {
    const [id, segment, ...rest] = project
    if (id === undefined || rest.length > 0) return null
    const page = scopedPageOf({ segment, routes: IOS_PROJECT_SECTION_ROUTES })
    if (page === undefined) return null
    return { scope: { kind: ESettingsScopeKind.Project, projectId: decode(id) }, page }
  }
  const personal = segmentsOf({ pathname, base: PERSONAL_BASE })
  if (personal === null || personal.length > 1) return null
  const scope = { kind: ESettingsScopeKind.Personal } as const
  const [segment] = personal
  if (segment === undefined) return { scope, page: null }
  const page = personalPageOfSegment(segment)
  return page === null ? null : { scope, page }
}

export const mobileHrefAtScope = ({
  from,
  to,
}: {
  from: ISettingsLocation | null
  to: TSettingsScopeRef
}): Href => {
  if (from === null || from.page === null) return mobileScopeHubOf(to)
  const location = settingsLocationOfPath(settingsHrefAtScope({ from, to }))
  return location === null ? mobileScopeHubOf(to) : mobileHrefOfLocation(location)
}

export const mobileHrefOfWebPath = (path: string): Href | null => {
  const location = settingsLocationOfPath(path)
  return location === null ? null : mobileHrefOfLocation(location)
}

export type IScopeSwitcherParams = { kind?: string; id?: string }

export const scopeSwitcherParamsOf = (
  scope: TSettingsScopeRef,
): { kind: ESettingsScopeKind; id: string } => {
  if (scope.kind === ESettingsScopeKind.Group) return { kind: scope.kind, id: scope.groupId }
  if (scope.kind === ESettingsScopeKind.Project) return { kind: scope.kind, id: scope.projectId }
  return { kind: scope.kind, id: '' }
}

export const scopeOfSwitcherParams = ({ kind, id }: IScopeSwitcherParams): TSettingsScopeRef => {
  if (kind === ESettingsScopeKind.Group && id) return { kind, groupId: id }
  if (kind === ESettingsScopeKind.Project && id) return { kind, projectId: id }
  return { kind: ESettingsScopeKind.Personal }
}
