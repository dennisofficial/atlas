import { EProjectSettingsSection } from '@/features/project-settings/project-settings-nav'

import { EPageStatus, type PageStatusInfo } from './page-status-kind'

export const PROJECT_SECTION_STATUS: Record<EProjectSettingsSection, PageStatusInfo> = {
  [EProjectSettingsSection.Overview]: {
    status: EPageStatus.Partial,
    detail:
      'Repository, base branch and additional repositories reach sandboxes. Name and description are saved without effect.',
  },
  [EProjectSettingsSection.Instructions]: {
    status: EPageStatus.Live,
    detail:
      "Loaded into every thread of this project, after the personal and group instructions and before the repository's AGENTS.md files.",
  },
  [EProjectSettingsSection.Sandbox]: {
    status: EPageStatus.Live,
  },
  [EProjectSettingsSection.Access]: {
    status: EPageStatus.Live,
    detail: 'Delivered to every session of this project at the start of its next turn.',
  },
  [EProjectSettingsSection.Skills]: {
    status: EPageStatus.Live,
    detail: 'Saved for this project and written into its sandboxes when they start.',
  },
  [EProjectSettingsSection.Mcp]: {
    status: EPageStatus.Live,
    detail:
      'Servers reach every session of this project; OAuth sign-ins are yours and shared across projects.',
  },
  [EProjectSettingsSection.PullRequests]: {
    status: EPageStatus.Live,
  },
}
