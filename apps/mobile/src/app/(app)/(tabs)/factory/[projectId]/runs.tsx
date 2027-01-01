import { useLocalSearchParams } from 'expo-router'

import { FactoryRunsScreen } from '../../../../../factory/runs/factory-runs-screen'

export default function FactoryRunsRoute() {
  const { projectId } = useLocalSearchParams<{ projectId: string }>()
  return <FactoryRunsScreen projectId={projectId} />
}
