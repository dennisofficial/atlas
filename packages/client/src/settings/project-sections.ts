import type { INavGroup } from './settings-pages'

export enum EProjectSettingsSection {
  Overview = 'overview',
  Instructions = 'instructions',
  Sandbox = 'sandbox',
  Access = 'access',
  Skills = 'skills',
  Mcp = 'mcp',
  PullRequests = 'pull-requests',
}

export type IProjectSectionItem = {
  section: EProjectSettingsSection
  label: string
}

export const PROJECT_NAV_GROUPS: INavGroup<IProjectSectionItem>[] = [
  {
    label: 'Project',
    items: [
      { section: EProjectSettingsSection.Overview, label: 'Overview' },
      { section: EProjectSettingsSection.PullRequests, label: 'Pull requests' },
    ],
  },
  {
    label: 'Agent',
    items: [
      { section: EProjectSettingsSection.Instructions, label: 'Instructions' },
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

export const PROJECT_SECTIONS: readonly IProjectSectionItem[] = PROJECT_NAV_GROUPS.flatMap(
  (group) => group.items,
)
