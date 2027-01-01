import type { BacklogItemSummary } from '@dltech/atlas-protocol'
import { useCallback, useState } from 'react'

import { EResourceState } from '../settings/api-resource-state'
import { useApiResource } from '../settings/use-api-resource'
import type { BacklogApi } from './backlog-api'
import { useBacklogClient } from './use-backlog-client'
import { useBacklogLive } from './use-backlog-live'

type OpenLoad = { key: string; items: readonly BacklogItemSummary[]; closedTotal: number }
type ClosedLoad = { key: string; items: readonly BacklogItemSummary[]; total: number }

export type IBacklogList = {
  client: BacklogApi | null
  state: EResourceState
  items: readonly BacklogItemSummary[] | null
  closedTotal: number
  closed: readonly BacklogItemSummary[] | null
  closedState: EResourceState
  closedShown: boolean
  toggleClosed: () => void
  reload: () => void
}

export const useBacklogList = ({
  projectId,
  routineId,
}: {
  projectId: string | undefined
  routineId?: string | null | undefined
}): IBacklogList => {
  const client = useBacklogClient()
  const key = JSON.stringify([projectId, routineId])
  const [closedShown, setClosedShown] = useState(false)

  const loadOpen = useCallback(async (): Promise<OpenLoad | null> => {
    if (client === null || projectId === undefined) return null
    const args = { projectId, routineId }
    const [items, closedTotal] = await Promise.all([client.list(args), client.closedTotal(args)])
    return { key, items, closedTotal }
  }, [client, projectId, routineId, key])

  const loadClosed = useCallback(async (): Promise<ClosedLoad | null> => {
    if (client === null || projectId === undefined || !closedShown) return null
    const { items, total } = await client.closed({ projectId, routineId })
    return { key, items, total }
  }, [client, projectId, routineId, key, closedShown])

  const open = useApiResource({ load: loadOpen, deps: [loadOpen] })
  const closed = useApiResource({ load: loadClosed, deps: [loadClosed] })
  const reloadOpen = open.reload
  const reloadClosed = closed.reload
  const reload = useCallback(() => {
    reloadOpen()
    reloadClosed()
  }, [reloadOpen, reloadClosed])
  useBacklogLive({ projectId, reload })

  const held = open.data?.key === key ? open.data : null
  const heldClosed = closed.data?.key === key ? closed.data : null

  return {
    client,
    state: open.state,
    items: held?.items ?? null,
    closedTotal: held?.closedTotal ?? 0,
    closed: heldClosed?.items ?? null,
    closedState: closed.state,
    closedShown,
    toggleClosed: useCallback(() => setClosedShown((shown) => !shown), []),
    reload,
  }
}
