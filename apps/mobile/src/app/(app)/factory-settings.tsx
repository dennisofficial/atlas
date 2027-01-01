import { useLocalSearchParams } from 'expo-router'

import { FactorySettingsScreen } from '../../factory/setup/factory-settings-screen'

export default function FactorySettingsRoute() {
  const { projectId } = useLocalSearchParams<{ projectId: string }>()
  return <FactorySettingsScreen projectId={projectId} />
}
