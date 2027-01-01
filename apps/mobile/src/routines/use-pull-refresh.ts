import { useCallback, useEffect, useState } from 'react'

import { EResourceState } from '../settings/api-resource-state'

export enum EPull {
  Idle = 'idle',
  Asked = 'asked',
  Loading = 'loading',
}

export const pullAfter = ({ pull, state }: { pull: EPull; state: EResourceState }): EPull => {
  if (pull === EPull.Idle) return EPull.Idle
  if (state === EResourceState.Loading) return EPull.Loading
  return pull === EPull.Loading ? EPull.Idle : EPull.Asked
}

export const usePullRefresh = ({
  state,
  reload,
}: {
  state: EResourceState
  reload: () => void
}): { refreshing: boolean; handleRefresh: () => void } => {
  const [pull, setPull] = useState(EPull.Idle)

  useEffect(() => {
    setPull((current) => pullAfter({ pull: current, state }))
  }, [state])

  const handleRefresh = useCallback(() => {
    setPull(state === EResourceState.Loading ? EPull.Loading : EPull.Asked)
    reload()
  }, [state, reload])

  return { refreshing: pull !== EPull.Idle, handleRefresh }
}
