import { isUnsupportedFactoryError } from '@dltech/atlas-client/factory'
import type { BacklogListOutput } from '@dltech/atlas-protocol'
import { useCallback } from 'react'

import { useBacklogClient } from '../backlog/use-backlog-client'
import { useBacklogLive } from '../backlog/use-backlog-live'
import { EResourceState } from '../settings/api-resource-state'
import { useApiResource } from '../settings/use-api-resource'

const NOTHING_SHIPPED: BacklogListOutput = { items: [], total: 0 }

export const useRoutineShipped = ({
  projectId,
  routineId,
}: {
  projectId: string | undefined
  routineId: string
}) => {
  const client = useBacklogClient()
  const load = useCallback(async (): Promise<BacklogListOutput | null> => {
    if (client === null || projectId === undefined) return null
    try {
      return await client.shipped({ projectId, routineId })
    } catch (error) {
      if (isUnsupportedFactoryError(error)) return NOTHING_SHIPPED
      throw error
    }
  }, [client, projectId, routineId])
  const held = useApiResource({ load, deps: [load] })
  useBacklogLive({ projectId, reload: held.reload })

  return {
    items: held.data?.items ?? NOTHING_SHIPPED.items,
    total: held.data?.total ?? 0,
    failed: held.state === EResourceState.Failed,
    reload: held.reload,
  }
}
