import {
  EProjectSettingsSection,
  type INavGroup,
  PROJECT_NAV_GROUPS,
} from '@dltech/atlas-client/settings'
import {
  BookOpenTextIcon,
  BoxIcon,
  GitPullRequestIcon,
  LayoutDashboardIcon,
  LockKeyholeIcon,
  PlugIcon,
  SparklesIcon,
  type LucideIcon,
} from 'lucide-react'

export { EProjectSettingsSection }

export type ProjectNavItem = {
  section: EProjectSettingsSection
  label: string
  icon: LucideIcon
}

const ICONS: Record<EProjectSettingsSection, LucideIcon> = {
  [EProjectSettingsSection.Overview]: LayoutDashboardIcon,
  [EProjectSettingsSection.Instructions]: BookOpenTextIcon,
  [EProjectSettingsSection.Sandbox]: BoxIcon,
  [EProjectSettingsSection.Access]: LockKeyholeIcon,
  [EProjectSettingsSection.Skills]: SparklesIcon,
  [EProjectSettingsSection.Mcp]: PlugIcon,
  [EProjectSettingsSection.PullRequests]: GitPullRequestIcon,
}

export const PROJECT_NAV_GROUPS_WITH_ICONS: INavGroup<ProjectNavItem>[] = PROJECT_NAV_GROUPS.map(
  (group) => ({
    ...(group.label === undefined ? {} : { label: group.label }),
    items: group.items.map((item) => ({ ...item, icon: ICONS[item.section] })),
  }),
)

export const PROJECT_NAV: readonly ProjectNavItem[] = PROJECT_NAV_GROUPS_WITH_ICONS.flatMap(
  (group) => group.items,
)

const PROJECT_SETTINGS_PATH = /^\/projects\/[^/]+\/settings\/([^/]+)/

export function projectSectionOfPath(pathname: string): EProjectSettingsSection | null {
  const segment = PROJECT_SETTINGS_PATH.exec(pathname)?.[1]
  return Object.values(EProjectSettingsSection).find((section) => section === segment) ?? null
}

export function hrefOfProjectSection({
  projectId,
  section,
}: {
  projectId: string
  section: EProjectSettingsSection
}): string {
  return `/projects/${encodeURIComponent(projectId)}/settings/${section}`
}
