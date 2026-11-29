import {
  ESettingsScopeKind,
  GROUP_NAV_GROUPS,
  type INavGroup,
  PROJECT_NAV_GROUPS,
  SETTINGS_NAV,
  type TSettingsScopeRef,
} from '@dltech/atlas-client/settings'
import type { Href } from 'expo-router'

import {
  IOS_GROUP_SECTION_ROUTES,
  IOS_PROJECT_SECTION_ROUTES,
  IOS_SETTINGS_ROUTES,
} from './settings-routes'

export type IScopeNavItem = {
  page: string
  label: string
  href: Href
  keywords?: readonly string[]
}

const routedGroupsOf = <TItem extends { label: string; keywords?: readonly string[] }>({
  groups,
  itemOf,
}: {
  groups: INavGroup<TItem>[]
  itemOf: (item: TItem) => IScopeNavItem | null
}): INavGroup<IScopeNavItem>[] =>
  groups
    .map((group) => ({
      ...(group.label === undefined ? {} : { label: group.label }),
      items: group.items.flatMap((item) => itemOf(item) ?? []),
    }))
    .filter((group) => group.items.length > 0)

const personalNavOf = (): INavGroup<IScopeNavItem>[] =>
  routedGroupsOf({
    groups: SETTINGS_NAV,
    itemOf: (item) => {
      const href = IOS_SETTINGS_ROUTES[item.page]
      if (href === undefined) return null
      return {
        page: item.page,
        label: item.label,
        href,
        ...(item.keywords === undefined ? {} : { keywords: item.keywords }),
      }
    },
  })

const projectNavOf = (projectId: string): INavGroup<IScopeNavItem>[] =>
  routedGroupsOf({
    groups: PROJECT_NAV_GROUPS,
    itemOf: (item) => {
      const route = IOS_PROJECT_SECTION_ROUTES[item.section]
      if (route === undefined) return null
      return { page: item.section, label: item.label, href: route({ id: projectId }) }
    },
  })

const groupNavOf = (groupId: string): INavGroup<IScopeNavItem>[] =>
  routedGroupsOf({
    groups: GROUP_NAV_GROUPS,
    itemOf: (item) => {
      const route = IOS_GROUP_SECTION_ROUTES[item.section]
      if (route === undefined) return null
      return { page: item.section, label: item.label, href: route({ id: groupId }) }
    },
  })

export const scopeNavOf = (scope: TSettingsScopeRef): INavGroup<IScopeNavItem>[] => {
  if (scope.kind === ESettingsScopeKind.Group) return groupNavOf(scope.groupId)
  if (scope.kind === ESettingsScopeKind.Project) return projectNavOf(scope.projectId)
  return personalNavOf()
}
