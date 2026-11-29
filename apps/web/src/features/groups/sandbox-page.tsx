'use client'

import { EConfigLayer } from '@dltech/atlas-wire/web'
import {
  diskSettingValuesOf,
  ESettingsScopeKind,
  ownValuesOf,
  sandboxOfValues,
  sizeSettingValuesOf,
} from '@dltech/atlas-client/settings'

import { LoadingRegion } from '@/features/settings/data/shared/query-gate'
import { runAction } from '@/features/settings/data/shared/run-action'
import { useSettingLayers } from '@/features/settings/data/shared/use-layers'
import { LayeredSandboxSections } from '@/features/settings/parts/layers/layered-sandbox-sections'
import { SandboxUsageCard } from '@/features/settings/parts/layers/sandbox-usage-card'
import { useSettingsScope } from '@/features/settings/scope/settings-scope'
import { EQueryState } from '@/lib/use-cloud-query'

import { useGroupContext } from './data/group-context'
import { patchGroupSettings } from './data/group-settings-api'

const LOADING_KEYS = ['a', 'b']

function SandboxSkeleton() {
  return (
    <LoadingRegion label="group sandbox settings" className="flex flex-col gap-6">
      {LOADING_KEYS.map((key) => (
        <div key={key} className="h-20 w-full rounded-xl bg-muted" />
      ))}
    </LoadingRegion>
  )
}

export function GroupSandboxPage() {
  const { group } = useGroupContext()
  const scope = useSettingsScope()
  const layers = useSettingLayers(scope)
  if (layers.state !== EQueryState.Ready) return <SandboxSkeleton />

  const saved = sandboxOfValues(ownValuesOf({ layers: layers.data, own: EConfigLayer.Group }))
  const handleSave = async (values: Record<string, string | null>): Promise<void> => {
    await runAction({
      work: () => patchGroupSettings({ groupId: group.id, values }),
      success: 'Sandbox settings saved',
    })
    layers.reload()
  }
  return (
    <>
      <LayeredSandboxSections
        layers={layers.data}
        own={{
          layer: EConfigLayer.Group,
          name: group.name,
          scope: { kind: ESettingsScopeKind.Group, groupId: group.id },
          size: saved.size,
          diskGb: saved.diskGb,
        }}
        onSaveSize={(size) => handleSave(sizeSettingValuesOf(size))}
        onSaveDisk={(diskGb) => handleSave(diskSettingValuesOf(diskGb))}
      />
      <SandboxUsageCard viewer={{ kind: ESettingsScopeKind.Group, groupId: group.id }} />
    </>
  )
}
