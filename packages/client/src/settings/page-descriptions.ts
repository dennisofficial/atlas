import { GROUP_DESCRIPTION } from './groups'
import { GROUP_INSTRUCTIONS_DESCRIPTION, INSTRUCTIONS_DESCRIPTION } from './instructions'
import { MEMORY_PAGE_DESCRIPTION } from './memory'
import { ESettingsScopeKind } from './scope-navigation'
import { ESettingsPage } from './settings-pages'
import { SKILL_PRECEDENCE_COPY } from './skills/skill-format'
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
    'Where Atlas gets model access. Each provider uses one account: the one marked In use.',
  [ESettingsPage.Instructions]: INSTRUCTIONS_DESCRIPTION,
  [ESettingsPage.Skills]: `${skillsDescriptionOf(personalSkillTarget)} ${SKILL_PRECEDENCE_COPY}`,
  [ESettingsPage.Memory]: MEMORY_PAGE_DESCRIPTION,
  [ESettingsPage.Agent]:
    'How the agent reads context, compacts and works. Every sandbox loads these when it starts.',
  [ESettingsPage.Classifier]:
    'One model answers the yes or no questions behind skill suggestion and the Jev code review. It is never your chat model.',
  [ESettingsPage.Quality]:
    'An advisory review after each file write. Every sandbox loads these when it starts.',
  [ESettingsPage.Experimental]:
    'Behavior still proving itself. Every sandbox loads these when it starts.',
  [ESettingsPage.Sandbox]:
    'Your defaults for every cloud sandbox. Groups and projects can override them, and the list below shows where.',
  [ESettingsPage.Access]:
    'Secrets and files for every project. A project value with the same name or path wins.',
  [ESettingsPage.Integrations]:
    'Connect accounts and tools so threads can reach beyond the sandbox.',
  [ESettingsPage.Groups]: GROUP_DESCRIPTION,
}

const GROUP: TDescriptions = {
  overview: 'A group shares its access, settings, skills and MCP servers with every project in it.',
  instructions: GROUP_INSTRUCTIONS_DESCRIPTION,
  skills: `${skillsDescriptionOf(groupSkillTarget({ groupId: '' }))} ${SKILL_PRECEDENCE_COPY}`,
  sandbox:
    'The machine and disk a new cloud sandbox boots on in this group. Anything you do not set here is inherited from Personal.',
  access:
    'Tell the agent what each secret and file gives it access to. Atlas sends this to every session.',
  mcp: 'Group servers reach every project in this group and override your personal servers.',
}

const PROJECT: TDescriptions = {
  overview: 'How Atlas names, clones, and ships this project.',
  'pull-requests': 'How GitHub events and comment edits for this project reach Atlas.',
  skills: `${skillsDescriptionOf(projectSkillTarget({ projectId: '' }))} ${SKILL_PRECEDENCE_COPY}`,
  sandbox:
    'The machine and disk a new cloud sandbox boots on for this project. Anything you do not set here is inherited from the scope above.',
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
