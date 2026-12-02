'use client'

import { useCallback } from 'react'

import { type ESandboxType, sandboxTypeSchema } from '@dltech/atlas-core'
import { SANDBOX_TYPE_SETTING_KEY, sandboxTypeOfLayers } from '@dltech/atlas-client/settings'
import type { LayeredSettingLayer } from '@dltech/atlas-wire/web'

import { api, cloudCall } from '@/lib/api-client'
import { useCloudSettings } from '@/lib/cloud-settings'
import { EQueryState, useCloudQuery } from '@/lib/use-cloud-query'

const NO_LAYERS: readonly LayeredSettingLayer[] = []

export const sandboxTypeDefaultOf = ({
  layers,
  personal,
}: {
  layers: readonly LayeredSettingLayer[] | undefined
  personal: ESandboxType | undefined
}): ESandboxType | undefined => (layers === undefined ? personal : sandboxTypeOfLayers(layers))

export function useSandboxTypeDefault(projectId: string | null): ESandboxType | undefined {
  const settings = useCloudSettings()
  const load = useCallback(
    async () =>
      projectId === null
        ? NO_LAYERS
        : (await cloudCall(api.projectResources.layeredSettings.query({ projectId }))).layers,
    [projectId],
  )
  const layers = useCloudQuery({
    key: projectId === null ? 'sandbox-type:personal' : `setting-layers:project:${projectId}`,
    load,
  })
  if (projectId === null) {
    return settings.query.state === EQueryState.Ready
      ? settings.read({ key: SANDBOX_TYPE_SETTING_KEY, schema: sandboxTypeSchema })
      : undefined
  }
  return layers.state === EQueryState.Ready ? sandboxTypeOfLayers(layers.data) : undefined
}
