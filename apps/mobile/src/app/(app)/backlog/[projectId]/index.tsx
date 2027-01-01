import { useLocalSearchParams } from 'expo-router'

import { BacklogScreen } from '../../../../backlog/backlog-screen'

export default function BacklogRoute() {
  const { projectId, projectName } = useLocalSearchParams<{
    projectId: string
    projectName?: string
  }>()
  return <BacklogScreen projectId={projectId} projectName={projectName} />
}
