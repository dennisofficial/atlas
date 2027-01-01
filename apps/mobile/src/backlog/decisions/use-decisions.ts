import type { BacklogDecisionsOutput } from '@dltech/atlas-protocol'
import { useCallback } from 'react'

import type { EResourceState } from '../../settings/api-resource-state'
import { useApiResource } from '../../settings/use-api-resource'
import type { BacklogApi } from '../backlog-api'
import { useBacklogClient } from '../use-backlog-client'
import { useBacklogLive } from '../use-backlog-live'

export type IDecisions = {
  client: BacklogApi | null
  items: BacklogDecisionsOutput['items'] | null
  state: EResourceState
  reload: () => void
}

export const useDecisions = (): IDecisions => {
  const client = useBacklogClient()
  const load = useCallback(
    async (): Promise<BacklogDecisionsOutput['items'] | null> =>
      client === null ? null : client.decisions(),
    [client],
  )
  const { data, state, reload } = useApiResource({ load, deps: [load] })
  useBacklogLive({ projectId: undefined, reload })
  return { client, items: data, state, reload }
}
