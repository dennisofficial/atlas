import {
  EGroupSettingsSection,
  EProjectSettingsSection,
  GROUP_NAV_GROUPS,
  type INavGroup,
  type TGroupSection,
} from '@dltech/atlas-client/settings'
import {
  BookOpenTextIcon,
  BoxIcon,
  LayoutDashboardIcon,
  LockKeyholeIcon,
  PlugIcon,
  SparklesIcon,
  type LucideIcon,
} from 'lucide-react'

export { EGroupSettingsSection, type TGroupSection as GroupSection }

export type GroupNavItem = {
  section: TGroupSection
  label: string
  icon: LucideIcon
}

const ICONS: Record<TGroupSection, LucideIcon> = {
  [EProjectSettingsSection.Overview]: LayoutDashboardIcon,
  [EGroupSettingsSection.Instructions]: BookOpenTextIcon,
  [EProjectSettingsSection.Sandbox]: BoxIcon,
  [EProjectSettingsSection.Access]: LockKeyholeIcon,
  [EProjectSettingsSection.Skills]: SparklesIcon,
  [EProjectSettingsSection.Mcp]: PlugIcon,
}

export const GROUP_NAV_GROUPS_WITH_ICONS: INavGroup<GroupNavItem>[] = GROUP_NAV_GROUPS.map(
  (group) => ({
    ...(group.label === undefined ? {} : { label: group.label }),
    items: group.items.map((item) => ({ ...item, icon: ICONS[item.section] })),
  }),
)

export const GROUP_NAV: readonly GroupNavItem[] = GROUP_NAV_GROUPS_WITH_ICONS.flatMap(
  (group) => group.items,
)

export const GROUP_SECTIONS: readonly TGroupSection[] = GROUP_NAV.map((item) => item.section)

const GROUP_SETTINGS_PATH = /^\/groups\/[^/]+\/settings\/([^/]+)/

export const groupSectionOfPath = (pathname: string): TGroupSection | null => {
  const segment = GROUP_SETTINGS_PATH.exec(pathname)?.[1]
  return GROUP_SECTIONS.find((section) => section === segment) ?? null
}

export const hrefOfGroupSection = (args: { groupId: string; section: TGroupSection }): string =>
  `/groups/${encodeURIComponent(args.groupId)}/settings/${args.section}`

export const GROUPS_HREF = '/settings/groups'
