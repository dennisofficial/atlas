import { useLocalSearchParams } from 'expo-router'

import { FactoryProjectScreen } from '../../../../../factory/project/factory-project-screen'

export default function FactoryProjectRoute() {
  const { projectId } = useLocalSearchParams<{ projectId: string }>()
  return <FactoryProjectScreen projectId={projectId} />
}
