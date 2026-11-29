import { ESettingsPage } from '../settings-nav'
import { EPageStatus, type PageStatusInfo } from './page-status-kind'

export const PERSONAL_PAGE_STATUS = {
  [ESettingsPage.Account]: { status: EPageStatus.Live },
  [ESettingsPage.Integrations]: {
    status: EPageStatus.Live,
    detail:
      'MCP servers are saved to your account and reach every sandbox, including running ones.',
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
      'File icons apply in the app. The theme shows on this page only. Density, code font size, diff stat and reduce motion are saved without effect.',
  },
  [ESettingsPage.Notifications]: {
    status: EPageStatus.Live,
    detail: 'Read when Atlas decides whether to notify you.',
  },
  [ESettingsPage.Behaviour]: {
    status: EPageStatus.Live,
    detail: 'Saved to your account. The agent and the classifier read it in every new session.',
  },
  [ESettingsPage.Experimental]: {
    status: EPageStatus.Live,
    detail: 'Saved to your account and delivered to every sandbox when it starts.',
  },
  [ESettingsPage.Security]: {
    status: EPageStatus.Live,
    detail: 'Signed-in sessions come from your account and can be revoked.',
  },
} as const satisfies Partial<Record<ESettingsPage, PageStatusInfo>>
