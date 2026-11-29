import { ESettingsPage } from '../settings-nav'
import { EPageStatus, type PageStatusInfo } from './page-status-kind'

export const PERSONAL_PAGE_STATUS = {
  [ESettingsPage.Account]: {
    status: EPageStatus.Partial,
    detail: 'Name, email and GitHub login are real. Thread count is not reported yet.',
  },
  [ESettingsPage.Integrations]: {
    status: EPageStatus.Partial,
    detail:
      'The GitHub connection is real (connect GitHub from the terminal with `atlas`). MCP servers are saved to your account and reach every sandbox, including running ones; sign in here to servers that ask for OAuth.',
  },
  [ESettingsPage.Instructions]: {
    status: EPageStatus.Live,
    detail: 'Saved to your account and delivered to every sandbox when it starts.',
  },
  [ESettingsPage.Skills]: {
    status: EPageStatus.Live,
    detail: 'Saved to your account and written into every sandbox when it starts.',
  },
  [ESettingsPage.Memory]: { status: EPageStatus.Live },
  [ESettingsPage.ModelsEffort]: {
    status: EPageStatus.Live,
    detail: 'Saved to your account and delivered to every sandbox when it starts.',
  },
  [ESettingsPage.Providers]: { status: EPageStatus.Live },
  [ESettingsPage.Classifier]: {
    status: EPageStatus.Live,
    detail: 'Saved to your account and read by every new session.',
  },
  [ESettingsPage.Sandbox]: {
    status: EPageStatus.Live,
    detail:
      'Saved to your account and applied when a sandbox is created. A group or project value wins.',
  },
  [ESettingsPage.Access]: {
    status: EPageStatus.Live,
    detail: 'Delivered to every cloud thread at the start of its next turn.',
  },
  [ESettingsPage.Groups]: {
    status: EPageStatus.Live,
    detail:
      'A group shares its secrets, files, settings, skills and MCP servers with every project in it.',
  },
  [ESettingsPage.Appearance]: {
    status: EPageStatus.Stored,
    detail:
      'The theme is applied to this page; density, font size and motion are saved but not applied yet.',
  },
  [ESettingsPage.Notifications]: { status: EPageStatus.Stored },
  [ESettingsPage.Agent]: {
    status: EPageStatus.Live,
    detail: 'Saved to your account and delivered to every sandbox when it starts.',
  },
  [ESettingsPage.Experimental]: {
    status: EPageStatus.Live,
    detail: 'Saved to your account and delivered to every sandbox when it starts.',
  },
  [ESettingsPage.Quality]: {
    status: EPageStatus.Live,
    detail: 'Saved to your account and delivered to every sandbox when it starts.',
  },
  [ESettingsPage.Security]: {
    status: EPageStatus.Live,
    detail: 'Signed-in sessions come from your account and can be revoked.',
  },
} as const satisfies Partial<Record<ESettingsPage, PageStatusInfo>>
