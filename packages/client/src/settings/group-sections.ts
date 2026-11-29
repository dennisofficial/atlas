import { EProjectSettingsSection } from './project-sections'
import type { INavGroup } from './settings-pages'

export enum EGroupSettingsSection {
  Instructions = 'instructions',
}

export type TGroupSection =
  | Exclude<EProjectSettingsSection, EProjectSettingsSection.PullRequests>
  | EGroupSettingsSection

export type IGroupSectionItem = {
  section: TGroupSection
  label: string
}

export const GROUP_NAV_GROUPS: INavGroup<IGroupSectionItem>[] = [
  {
    label: 'Group',
    items: [{ section: EProjectSettingsSection.Overview, label: 'Overview' }],
  },
  {
    label: 'Agent',
    items: [
      { section: EGroupSettingsSection.Instructions, label: 'Instructions' },
      { section: EProjectSettingsSection.Skills, label: 'Skills' },
    ],
  },
  {
    label: 'Environment',
    items: [
      { section: EProjectSettingsSection.Sandbox, label: 'Sandbox' },
      { section: EProjectSettingsSection.Access, label: 'Access' },
      { section: EProjectSettingsSection.Mcp, label: 'MCP' },
    ],
  },
]

export const GROUP_SECTIONS: readonly IGroupSectionItem[] = GROUP_NAV_GROUPS.flatMap(
  (group) => group.items,
)
