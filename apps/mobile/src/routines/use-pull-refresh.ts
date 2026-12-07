import { useCallback, useEffect, useState } from 'react'

import { EResourceState } from '../settings/api-resource-state'

export const usePullRefresh = ({
  state,
  reload,
}: {
  state: EResourceState
  reload: () => void
}): { refreshing: boolean; handleRefresh: () => void } => {
  const [refreshing, setRefreshing] = useState(false)

  useEffect(() => {
    if (refreshing && state !== EResourceState.Loading) setRefreshing(false)
  }, [refreshing, state])

  const handleRefresh = useCallback(() => {
    setRefreshing(true)
    reload()
  }, [reload])

  return { refreshing, handleRefresh }
}
