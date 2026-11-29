import { ESettingsScopeKind, type TSettingsScopeRef } from '@dltech/atlas-client/settings'

import { GROUP_SECTION_STATUS } from '@/features/groups/group-settings-status'

import {
  type PageStatusInfo,
  PROJECT_SECTION_STATUS,
  SETTINGS_PAGE_STATUS,
} from '../status/page-status'

const statusTableOf = (scope: TSettingsScopeRef): Readonly<Record<string, PageStatusInfo>> => {
  if (scope.kind === ESettingsScopeKind.Group) return GROUP_SECTION_STATUS
  if (scope.kind === ESettingsScopeKind.Project) return PROJECT_SECTION_STATUS
  return SETTINGS_PAGE_STATUS
}

export const pageStatusOf = ({
  scope,
  page,
}: {
  scope: TSettingsScopeRef
  page: string
}): PageStatusInfo | undefined => statusTableOf(scope)[page]
