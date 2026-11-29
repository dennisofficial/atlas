import { ESettingsScopeKind } from '@dltech/atlas-client/settings'
import { useLocalSearchParams } from 'expo-router'

import { ScopeHub } from '../../../../settings/scope-hub'

export default function GroupSettingsScreen() {
  const { groupId } = useLocalSearchParams<{ groupId: string }>()
  return <ScopeHub scope={{ kind: ESettingsScopeKind.Group, groupId }} />
}
