import {
  ESettingsScopeKind,
  type INavGroup,
  settingsLocationOfPath,
  settingsPageHref,
  type TSettingsScopeRef,
} from '@dltech/atlas-client/settings'
import type { LucideIcon } from 'lucide-react'

import { GROUP_NAV_GROUPS_WITH_ICONS } from '@/features/groups/group-settings-nav'
import { PROJECT_NAV_GROUPS_WITH_ICONS } from '@/features/project-settings/project-settings-nav'

import { SETTINGS_NAV } from '../settings-nav'

export type ShellNavItem = {
  page: string
  label: string
  icon: LucideIcon
  href: string
  keywords?: readonly string[]
}

export type ShellNavGroup = INavGroup<ShellNavItem>

const withHrefs = ({
  groups,
  scope,
}: {
  groups: INavGroup<{
    page: string
    label: string
    icon: LucideIcon
    keywords?: readonly string[]
  }>[]
  scope: TSettingsScopeRef
}): ShellNavGroup[] =>
  groups.map((group) => ({
    ...(group.label === undefined ? {} : { label: group.label }),
    items: group.items.map((item) => ({
      ...item,
      href: settingsPageHref({ scope, page: item.page }),
    })),
  }))

export const navGroupsOf = (scope: TSettingsScopeRef): ShellNavGroup[] => {
  if (scope.kind === ESettingsScopeKind.Group) {
    return withHrefs({
      scope,
      groups: GROUP_NAV_GROUPS_WITH_ICONS.map((group) => ({
        ...group,
        items: group.items.map(({ section, ...item }) => ({ ...item, page: section })),
      })),
    })
  }
  if (scope.kind === ESettingsScopeKind.Project) {
    return withHrefs({
      scope,
      groups: PROJECT_NAV_GROUPS_WITH_ICONS.map((group) => ({
        ...group,
        items: group.items.map(({ section, ...item }) => ({ ...item, page: section })),
      })),
    })
  }
  return withHrefs({ scope, groups: SETTINGS_NAV })
}

export const activePageOf = ({
  groups,
  pathname,
}: {
  groups: readonly ShellNavGroup[]
  pathname: string
}): ShellNavItem | null => {
  const page = settingsLocationOfPath(pathname)?.page
  return groups.flatMap((group) => group.items).find((item) => item.page === page) ?? null
}
