import { ALL_ROUTINES, routineFilterOf } from '@dltech/atlas-client/backlog'
import { EBacklogState } from '@dltech/atlas-core'
import type { BacklogItemSummary } from '@dltech/atlas-protocol'
import { useCallback, useEffect, useRef, useState } from 'react'

import type { EResourceState } from '../../settings/api-resource-state'
import { useApiResource } from '../../settings/use-api-resource'
import { alertBacklogRefusal } from '../backlog-alerts'
import { useBacklogClient } from '../use-backlog-client'
import { useBacklogLive } from '../use-backlog-live'
import { createBacklogMoveQueue, type IBacklogOrderView } from './backlog-moves'

const backlogMoves = createBacklogMoveQueue({
  onUnwatchedFailure: (message) => alertBacklogRefusal({ title: 'Order not saved', message }),
})

export type IBacklogOrder = {
  items: readonly BacklogItemSummary[] | null
  hidden: number
  total: number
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
  const load = useCallback(async () => {
    if (client === null) return null
    const { items, total } = await client.list({ projectId, routineId: routineFilterOf(routine) })
    return {
      items: items.filter((item) => item.state !== EBacklogState.NeedsDecision),
      hidden: total - items.length,
      total,
    }
  }, [client, projectId, routine])
  const { data, state, reload } = useApiResource({ load, deps: [load] })
  useBacklogLive({ projectId, reload })
  const [items, setItems] = useState<readonly BacklogItemSummary[] | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const view = useRef<IBacklogOrderView | null>(null)

  useEffect(() => {
    const opened = backlogMoves.open({
      projectId,
      onOrder: setItems,
      onFailure: setFailure,
      onSettled: reload,
    })
    view.current = opened
    return opened.close
  }, [projectId, reload])

  useEffect(() => {
    if (data !== null) view.current?.load(data.items)
  }, [data])

  const move = ({ number, to }: { number: number; to: number }) => {
    if (client === null) return
    void view.current?.move({
      number,
      to,
      save: ({ number: moved, place }) => client.update({ projectId, number: moved, place }),
    })
  }

  return {
    items,
    hidden: data?.hidden ?? 0,
    total: data?.total ?? 0,
    state,
    failure,
    reload,
    move,
  }
}
