import { useLocalSearchParams } from 'expo-router'

import { BacklogReorderScreen } from '../../backlog/reorder/backlog-reorder-screen'

export default function BacklogReorderRoute() {
  const { projectId, routine } = useLocalSearchParams<{ projectId: string; routine?: string }>()
  return <BacklogReorderScreen projectId={projectId} routine={routine} />
}
