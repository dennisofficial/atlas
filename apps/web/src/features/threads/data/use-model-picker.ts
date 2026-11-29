import { MODEL_PICKER_KEY } from '@/lib/cloud-keys'
import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { z } from 'zod'

import { decodeModelFavourites, encodeModelFavourites } from '@dltech/atlas-wire/web'

import { fetchAccounts } from '@/features/settings/data/personal/accounts-api'
import { useCloudSettings } from '@/lib/cloud-settings'
import { EQueryState, useCloudQuery } from '@/lib/use-cloud-query'

import { modelOptionsOfSource, type ModelOptions, type ModelsSource } from './model-options'
import { fetchModels, loadModelsSource } from './models-api'
import { readModelsCache, writeModelsCache } from './models-source-cache'

const loadSource = () => loadModelsSource({ loadModels: fetchModels, loadAccounts: fetchAccounts })

export type ModelPicker = {
  ready: boolean
  options: ModelOptions
  personalId: string
  personalEffort: string
  personalFast: boolean
  pinned: string[]
  onPinnedChange: (ids: string[]) => void
}

export function useModelPicker(
  args: { currentIds?: readonly string[] | undefined } = {},
): ModelPicker {
  const source = useCloudQuery({
    key: MODEL_PICKER_KEY,
    load: loadSource,
  })
  const settings = useCloudSettings()
  const [localPinned, setLocalPinned] = useState<string[] | null>(null)
  const [cachedSource, setCachedSource] = useState<ModelsSource | undefined>(undefined)
  const liveResponse = source.data?.kind === 'live' ? source.data.response : undefined
  useLayoutEffect(() => {
    const response = readModelsCache()
    if (response !== undefined) setCachedSource({ kind: 'live', response })
  }, [])
  useEffect(() => {
    if (liveResponse !== undefined) writeModelsCache(liveResponse)
  }, [liveResponse])
  const { save, read } = settings

  const options = useMemo(
    () =>
      modelOptionsOfSource({
        source: source.data ?? cachedSource,
        ...(args.currentIds === undefined ? {} : { currentIds: args.currentIds }),
      }),
    [source.data, cachedSource, args.currentIds],
  )

  const stored = decodeModelFavourites(read({ key: 'model.favourites', schema: z.string() }))
  const pinned = localPinned ?? stored

  const handlePinnedChange = useCallback(
    (ids: string[]) => {
      setLocalPinned(ids)
      save({ 'model.favourites': encodeModelFavourites(ids) }).catch(() => setLocalPinned(null))
    },
    [save],
  )

  return {
    ready: source.state !== EQueryState.Loading && settings.query.state !== EQueryState.Loading,
    options,
    personalId: read({ key: 'model.id', schema: z.string() }),
    personalEffort: read({ key: 'model.effort', schema: z.string() }),
    personalFast: read({ key: 'model.fast', schema: z.boolean() }),
    pinned,
    onPinnedChange: handlePinnedChange,
  }
}
