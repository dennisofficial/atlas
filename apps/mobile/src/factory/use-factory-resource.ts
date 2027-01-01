import { isUnsupportedFactoryError } from '@dltech/atlas-client/factory'
import { useCallback, useState } from 'react'

import { useBacklogLive } from '../backlog/use-backlog-live'
import { useRoutinesVersion } from '../routines/routine-changes'
import { usePullRefresh } from '../routines/use-pull-refresh'
import { useReloadOnFocus } from '../skills/use-reload-on-focus'
import { EResourceState } from '../settings/api-resource-state'
import { useApiResource } from '../settings/use-api-resource'
import { type EFactoryPage, factoryPageOf, type TFactoryLoaded } from './factory-page-state'

export type IFactoryResource<T> = {
  page: EFactoryPage
  data: T | null
  stale: boolean
  refreshing: boolean
  reload: () => void
  handleRefresh: () => void
}

export const useFactoryResource = <T>(load: (() => Promise<T>) | null): IFactoryResource<T> => {
  const version = useRoutinesVersion()
  const guarded = useCallback(async (): Promise<TFactoryLoaded<T> | null> => {
    if (load === null) return null
    try {
      return { supported: true, data: await load() }
    } catch (error) {
      if (isUnsupportedFactoryError(error)) return { supported: false }
      throw error
    }
  }, [load])
  const resource = useApiResource({ load: guarded, deps: [guarded, version] })
  const { state, settled, reload } = resource
  useBacklogLive({ projectId: undefined, reload })
  useReloadOnFocus(reload)
  const { refreshing, handleRefresh } = usePullRefresh({ settled, reload })
  const loaded = resource.data
  const [lastFailed, setLastFailed] = useState(false)
  const failed = state === EResourceState.Loading ? lastFailed : state === EResourceState.Failed
  if (failed !== lastFailed) setLastFailed(failed)
  return {
    page: factoryPageOf({ loaded, state }),
    data: loaded?.supported === true ? loaded.data : null,
    stale: failed && loaded !== null,
    refreshing,
    reload,
    handleRefresh,
  }
}
