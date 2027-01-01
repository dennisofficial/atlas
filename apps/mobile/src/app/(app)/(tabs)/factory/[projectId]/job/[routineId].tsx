import { useLocalSearchParams } from 'expo-router'

import { FactoryJobScreen } from '../../../../../../factory/job/factory-job-screen'

export default function FactoryJobRoute() {
  const { projectId, routineId } = useLocalSearchParams<{
    projectId: string
    routineId: string
  }>()
  return <FactoryJobScreen projectId={projectId} routineId={routineId} />
}
