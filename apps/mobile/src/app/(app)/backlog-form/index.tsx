import { useLocalSearchParams } from 'expo-router'
import { useState } from 'react'

import { BacklogFormScreen } from '../../../backlog/form/backlog-form-screen'
import { itemNumberOf } from '../../../backlog/backlog-routes'

export default function BacklogFormRoute() {
  const params = useLocalSearchParams<{
    projectId?: string
    number?: string
    routineId?: string
  }>()
  const [held] = useState(() => ({
    projectId: params.projectId ?? '',
    number: itemNumberOf(params.number),
    routineId: params.routineId,
  }))
  return <BacklogFormScreen {...held} />
}
