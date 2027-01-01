import type { BacklogReadOutput } from '@dltech/atlas-protocol'
import { useCallback } from 'react'

import { EResourceState } from '../../settings/api-resource-state'
import { useApiResource } from '../../settings/use-api-resource'
import type { BacklogApi } from '../backlog-api'
import { useBacklogClient } from '../use-backlog-client'
import { useBacklogLive } from '../use-backlog-live'

export type IBacklogItemResource = {
  client: BacklogApi | null
  data: BacklogReadOutput | null
  state: EResourceState
  settled: number
  reload: () => void
}

export const useBacklogItem = ({
  projectId,
  number,
}: {
  projectId: string
  number: number | undefined
}): IBacklogItemResource => {
  const client = useBacklogClient()
  const load = useCallback(async (): Promise<BacklogReadOutput | null> => {
    if (client === null || number === undefined) return null
    return client.read({ projectId, number })
  }, [client, projectId, number])
  const { data, state, settled, reload } = useApiResource({ load, deps: [load] })
  useBacklogLive({ projectId, reload })

  const held =
    data !== null && data.item.projectId === projectId && data.item.number === number ? data : null

  return {
    client,
    data: held,
    state: number === undefined ? EResourceState.Failed : state,
    settled,
    reload,
  }
}
