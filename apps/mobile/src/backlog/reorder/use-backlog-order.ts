import { ALL_ROUTINES, routineFilterOf } from '@dltech/atlas-client/backlog'
import { EBacklogState } from '@dltech/atlas-core'
import type { BacklogItemSummary } from '@dltech/atlas-protocol'
import { useCallback, useEffect, useMemo, useState } from 'react'

import type { EResourceState } from '../../settings/api-resource-state'
import { useApiResource } from '../../settings/use-api-resource'
import { useBacklogClient } from '../use-backlog-client'
import { useBacklogLive } from '../use-backlog-live'
import { createBacklogMoves } from './backlog-moves'

export type IBacklogOrder = {
  items: readonly BacklogItemSummary[] | null
  state: EResourceState
  failure: string | null
  reload: () => void
  move: (args: { number: number; to: number }) => void
}

export const useBacklogOrder = ({
  projectId,
  routine = ALL_ROUTINES,
}: {
  projectId: string
  routine?: string | undefined
}): IBacklogOrder => {
  const client = useBacklogClient()
  const load = useCallback(async (): Promise<readonly BacklogItemSummary[] | null> => {
    if (client === null) return null
    const items = await client.list({ projectId, routineId: routineFilterOf(routine) })
    return items.filter((item) => item.state !== EBacklogState.NeedsDecision)
  }, [client, projectId, routine])
  const { data, state, reload } = useApiResource({ load, deps: [load] })
  useBacklogLive({ projectId, reload })
  const [items, setItems] = useState<readonly BacklogItemSummary[] | null>(null)
  const [failure, setFailure] = useState<string | null>(null)

  useEffect(() => {
    if (data !== null) setItems(data)
  }, [data])

  const moves = useMemo(
    () =>
      client === null
        ? null
        : createBacklogMoves({
            save: ({ number, place }) => client.update({ projectId, number, place }),
            onOrder: setItems,
            onFailure: setFailure,
          }),
    [client, projectId],
  )

  const move = ({ number, to }: { number: number; to: number }) => {
    if (items === null || moves === null) return
    void moves.run({ items, number, to }).then(reload)
  }

  return { items, state, failure, reload, move }
}
