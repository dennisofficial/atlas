import type { BacklogDecisionsOutput } from '@dltech/atlas-protocol'
import { useCallback, useEffect, useState } from 'react'

import { EResourceState } from '../../settings/api-resource-state'
import { useApiResource } from '../../settings/use-api-resource'
import type { BacklogApi } from '../backlog-api'
import { useBacklogClient } from '../use-backlog-client'
import { useBacklogLive } from '../use-backlog-live'
import { decisionsViewOf, type EDecisionsView } from './decisions-view'

export type IDecisions = {
  client: BacklogApi | null
  items: BacklogDecisionsOutput['items'] | null
  state: EResourceState
  settled: number
  view: EDecisionsView
  reload: () => void
}

export const useDecisions = (): IDecisions => {
  const client = useBacklogClient()
  const load = useCallback(
    async (): Promise<BacklogDecisionsOutput['items'] | null> =>
      client === null ? null : client.decisions(),
    [client],
  )
  const { data, state, settled, reload } = useApiResource({ load, deps: [load] })
  useBacklogLive({ projectId: undefined, reload })
  const [lastFailed, setLastFailed] = useState(false)
  useEffect(() => {
    if (state !== EResourceState.Loading) setLastFailed(state === EResourceState.Failed)
  }, [state])
  const failed = state === EResourceState.Loading ? lastFailed : state === EResourceState.Failed
  const view = decisionsViewOf({ count: data?.length ?? null, state, failed })
  return { client, items: data, state, settled, view, reload }
}
