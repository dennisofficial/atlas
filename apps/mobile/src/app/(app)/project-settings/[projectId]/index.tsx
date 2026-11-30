import { ESettingsScopeKind } from '@dltech/atlas-client/settings'
import { useLocalSearchParams } from 'expo-router'

import { ScopeHub } from '../../../../settings/scope-hub'

export default function ProjectSettingsScreen() {
  const { projectId } = useLocalSearchParams<{ projectId: string }>()
  return <ScopeHub scope={{ kind: ESettingsScopeKind.Project, projectId }} />
}
