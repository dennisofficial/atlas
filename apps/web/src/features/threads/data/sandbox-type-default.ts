'use client'

import { useCallback } from 'react'

import { ESandboxType, sandboxTypeSchema } from '@dltech/atlas-core'
import {
  SANDBOX_TYPE_SETTING_KEY,
  sandboxTypeOfLayers,
  toggledSandboxTypeOf,
} from '@dltech/atlas-client/settings'
import type { LayeredSettingLayer } from '@dltech/atlas-wire/web'

import { api, cloudCall } from '@/lib/api-client'
import { useCloudSettings } from '@/lib/cloud-settings'
import { useCloudQuery } from '@/lib/use-cloud-query'

export type SandboxTypeChoice = { projectId: string | null; type: ESandboxType }

const NO_LAYERS: readonly LayeredSettingLayer[] = []

export const sandboxTypeDefaultOf = ({
  layers,
  personal,
}: {
  layers: readonly LayeredSettingLayer[] | undefined
  personal: ESandboxType
}): ESandboxType => (layers === undefined ? personal : sandboxTypeOfLayers(layers))

export const sandboxTypeOfChoice = ({
  choice,
  projectId,
  fallback,
}: {
  choice: SandboxTypeChoice | null
  projectId: string | null
  fallback: ESandboxType
}): ESandboxType => (choice !== null && choice.projectId === projectId ? choice.type : fallback)

export const toggledSandboxTypeChoiceOf = ({
  projectId,
  current,
}: {
  projectId: string | null
  current: ESandboxType
}): SandboxTypeChoice => ({ projectId, type: toggledSandboxTypeOf(current) })

export function useSandboxTypeDefault(projectId: string | null): ESandboxType {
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
  const personal = settings.read({ key: SANDBOX_TYPE_SETTING_KEY, schema: sandboxTypeSchema })
  return sandboxTypeDefaultOf({ layers: layers.data, personal })
}
