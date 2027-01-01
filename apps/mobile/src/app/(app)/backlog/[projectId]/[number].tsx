import { useLocalSearchParams } from 'expo-router'

import { itemNumberOf } from '../../../../backlog/backlog-routes'
import { BacklogItemScreen } from '../../../../backlog/item/backlog-item-screen'

export default function BacklogItemRoute() {
  const { projectId, number } = useLocalSearchParams<{ projectId: string; number: string }>()
  return <BacklogItemScreen projectId={projectId} number={itemNumberOf(number)} />
}
