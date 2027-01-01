import type { BacklogItemSummary } from '@dltech/atlas-protocol'
import { useCallback, useEffect, useState } from 'react'

import { EResourceState } from '../settings/api-resource-state'
import { useApiResource } from '../settings/use-api-resource'
import type { BacklogApi } from './backlog-api'
import { BACKLOG_SEARCH_DEBOUNCE_MS, backlogSearchOf } from './backlog-search'
import { useBacklogClient } from './use-backlog-client'
import { useBacklogLive } from './use-backlog-live'

type Load = { key: string; search: string; items: readonly BacklogItemSummary[]; total: number }
type OpenLoad = Load & { closedTotal: number }

export type IBacklogList = {
  client: BacklogApi | null
  state: EResourceState
  settled: number
  items: readonly BacklogItemSummary[] | null
  total: number
  closedTotal: number
  closed: readonly BacklogItemSummary[] | null
  closedState: EResourceState
  closedShown: boolean
  toggleClosed: () => void
  search: string
  handleSearch: (text: string) => void
  reload: () => void
}

const heldOf = <T extends Load>({
  load,
  key,
  search,
  state,
}: {
  load: T | null
  key: string
  search: string
  state: EResourceState
}): T | null => {
  if (load === null || load.key !== key) return null
  if (state === EResourceState.Failed && load.search !== search) return null
  return load
}

export const useBacklogList = ({
  projectId,
  routineId,
}: {
  projectId: string | undefined
  routineId?: string | null | undefined
}): IBacklogList => {
  const client = useBacklogClient()
  const [typed, setTyped] = useState('')
  const [search, setSearch] = useState('')
  const key = JSON.stringify([projectId, routineId, search !== ''])
  const [closedShown, setClosedShown] = useState(false)
  const closedWanted = closedShown || search !== ''

  useEffect(() => {
    const wait = typed === '' ? 0 : BACKLOG_SEARCH_DEBOUNCE_MS
    const timer = setTimeout(() => setSearch(backlogSearchOf(typed)), wait)
    return () => clearTimeout(timer)
  }, [typed])

  const loadOpen = useCallback(async (): Promise<OpenLoad | null> => {
    if (client === null || projectId === undefined) return null
    const args = { projectId, routineId, query: search }
    const [open, closedTotal] = await Promise.all([client.list(args), client.closedTotal(args)])
    return { key, search, items: open.items, total: open.total, closedTotal }
  }, [client, projectId, routineId, search, key])

  const loadClosed = useCallback(async (): Promise<Load | null> => {
    if (client === null || projectId === undefined || !closedWanted) return null
    const { items, total } = await client.closed({ projectId, routineId, query: search })
    return { key, search, items, total }
  }, [client, projectId, routineId, search, key, closedWanted])

  const open = useApiResource({ load: loadOpen, deps: [loadOpen] })
  const closed = useApiResource({ load: loadClosed, deps: [loadClosed] })
  const reloadOpen = open.reload
  const reloadClosed = closed.reload
  const reload = useCallback(() => {
    reloadOpen()
    reloadClosed()
  }, [reloadOpen, reloadClosed])
  useBacklogLive({ projectId, reload })

  const held = heldOf({ load: open.data, key, search, state: open.state })
  const heldClosed = heldOf({ load: closed.data, key, search, state: closed.state })

  return {
    client,
    state: open.state,
    settled: open.settled,
    items: held?.items ?? null,
    total: held?.total ?? 0,
    closedTotal: held?.closedTotal ?? 0,
    closed: heldClosed?.items ?? null,
    closedState: closed.state,
    closedShown: closedWanted,
    toggleClosed: useCallback(() => setClosedShown((shown) => !shown), []),
    search: held?.search ?? search,
    handleSearch: setTyped,
    reload,
  }
}
