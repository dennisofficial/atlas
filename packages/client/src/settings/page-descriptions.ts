import { INSTRUCTIONS_DESCRIPTION } from './instructions'
import { ESettingsScopeKind } from './scope-navigation'
import { ESettingsPage } from './settings-pages'
import {
  groupSkillTarget,
  personalSkillTarget,
  projectSkillTarget,
  skillsDescriptionOf,
} from './skills/skill-scope'

type TDescriptions = Readonly<Record<string, string>>

const PERSONAL: TDescriptions = {
  [ESettingsPage.Account]: 'Your profile and how you sign in.',
  [ESettingsPage.Security]: 'Devices signed in to your account.',
  [ESettingsPage.Notifications]: 'Decide where Atlas gets your attention.',
  [ESettingsPage.Appearance]: 'How Atlas looks on this device.',
  [ESettingsPage.ModelsEffort]:
    'Choose which model each part of the agent runs on and how hard it thinks.',
  [ESettingsPage.Providers]:
    'Where Atlas gets model access. Each provider uses the one account marked In use.',
  [ESettingsPage.Instructions]: INSTRUCTIONS_DESCRIPTION,
  [ESettingsPage.Skills]: skillsDescriptionOf(personalSkillTarget),
  [ESettingsPage.Memory]:
    'Notes the agent keeps across conversations, at global, group or project level.',
  [ESettingsPage.Behaviour]:
    'How the agent reads context and works, which model classifies, and how code is reviewed.',
  [ESettingsPage.Experimental]:
    'Behaviour still proving itself. Every sandbox loads these when it starts.',
  [ESettingsPage.Sandbox]:
    'Your defaults for every cloud sandbox. Groups and projects can override them.',
  [ESettingsPage.Access]:
    'Secrets and files for every project. A project value with the same name or path wins.',
  [ESettingsPage.Integrations]:
    'Connect accounts and tools so threads can reach beyond the sandbox.',
  [ESettingsPage.Groups]:
    'A group shares secrets, files, settings, skills and MCP servers with its projects.',
}

const GROUP: TDescriptions = {
  overview: 'A group shares its access, settings, skills and MCP servers with every project in it.',
  instructions:
    "Loaded in every thread of this group's projects, after your personal instructions.",
  skills: skillsDescriptionOf(groupSkillTarget({ groupId: '' })),
  sandbox:
    'The machine and disk new sandboxes boot on in this group. Unset values come from Personal.',
  access:
    'Tell the agent what each secret and file gives it access to. Atlas sends this to every session.',
  mcp: 'Group servers reach every project in this group and override your personal servers.',
}

const PROJECT: TDescriptions = {
  overview: 'How Atlas names and clones this project.',
  instructions:
    'Loaded in every thread of this project, after your personal and group instructions.',
  'pull-requests': 'How GitHub events and comment edits for this project reach Atlas.',
  skills: skillsDescriptionOf(projectSkillTarget({ projectId: '' })),
  sandbox:
    'The machine and disk new sandboxes boot on for this project. Unset values come from the scope above.',
  access:
    'Tell the agent what each secret and file gives it access to. Atlas sends this to every session.',
  mcp: 'Project servers override your group and personal servers.',
}

const TABLE_OF_SCOPE: Readonly<Record<ESettingsScopeKind, TDescriptions>> = {
  [ESettingsScopeKind.Personal]: PERSONAL,
  [ESettingsScopeKind.Group]: GROUP,
  [ESettingsScopeKind.Project]: PROJECT,
}

export const settingsPageDescriptionOf = ({
  kind,
  page,
}: {
  kind: ESettingsScopeKind
  page: string
}): string | null => TABLE_OF_SCOPE[kind][page] ?? null
