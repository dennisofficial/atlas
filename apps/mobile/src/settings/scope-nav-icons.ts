import { ESettingsPage, ESettingsScopeKind } from '@dltech/atlas-client/settings'
import {
  Bell,
  BookOpenText,
  Bot,
  Box,
  Brain,
  FlaskConical,
  Folder,
  FolderGit2,
  Gauge,
  GitPullRequest,
  LayoutDashboard,
  type LucideIcon,
  LockKeyhole,
  Palette,
  Plug,
  Server,
  Shield,
  Sparkles,
  User,
  Users,
  Wrench,
} from 'lucide-react-native'

const PERSONAL_ICONS: Readonly<Record<string, LucideIcon>> = {
  [ESettingsPage.Account]: User,
  [ESettingsPage.Security]: Shield,
  [ESettingsPage.Notifications]: Bell,
  [ESettingsPage.Appearance]: Palette,
  [ESettingsPage.ModelsEffort]: Gauge,
  [ESettingsPage.Providers]: Bot,
  [ESettingsPage.Instructions]: BookOpenText,
  [ESettingsPage.Skills]: Sparkles,
  [ESettingsPage.Memory]: Brain,
  [ESettingsPage.Behaviour]: Wrench,
  [ESettingsPage.Experimental]: FlaskConical,
  [ESettingsPage.Sandbox]: Server,
  [ESettingsPage.Access]: LockKeyhole,
  [ESettingsPage.Integrations]: Plug,
  [ESettingsPage.Groups]: Folder,
}

const SHARED_ICONS: Readonly<Record<string, LucideIcon>> = {
  overview: LayoutDashboard,
  'pull-requests': GitPullRequest,
  instructions: BookOpenText,
  skills: Sparkles,
  sandbox: Box,
  access: LockKeyhole,
  mcp: Plug,
}

export const iconOfPage = ({
  kind,
  page,
}: {
  kind: ESettingsScopeKind
  page: string
}): LucideIcon | undefined =>
  kind === ESettingsScopeKind.Personal ? PERSONAL_ICONS[page] : SHARED_ICONS[page]

export const SCOPE_KIND_ICONS: Readonly<Record<ESettingsScopeKind, LucideIcon>> = {
  [ESettingsScopeKind.Personal]: User,
  [ESettingsScopeKind.Group]: Users,
  [ESettingsScopeKind.Project]: FolderGit2,
}
