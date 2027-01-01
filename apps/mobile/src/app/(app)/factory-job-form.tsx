import { useLocalSearchParams } from 'expo-router'

import { FactoryJobFormScreen } from '../../factory/job/factory-job-form-screen'

export default function FactoryJobFormRoute() {
  const { projectId, routineId } = useLocalSearchParams<{
    projectId: string
    routineId: string
  }>()
  return <FactoryJobFormScreen projectId={projectId} routineId={routineId} />
}
