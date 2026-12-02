import {
  diskSettingValuesOf,
  ESettingsScopeKind,
  ownValuesOf,
  sandboxOfValues,
  sandboxTypeSettingValuesOf,
  sizeSettingValuesOf,
} from '@dltech/atlas-client/settings'
import { EConfigLayer, type LayeredSettingLayer } from '@dltech/atlas-wire/web'
import { useLocalSearchParams } from 'expo-router'

import { useAuth } from '../../../../auth/auth-provider'
import { EResourceState } from '../../../../settings/api-resource-state'
import { LayeredSandboxSections } from '../../../../settings/sandbox-sections'
import { SandboxUsageSection } from '../../../../settings/sandbox-usage-section'
import { StatusRows } from '../../../../settings/settings-parts'
import { SettingsScroll } from '../../../../settings/settings-scroll'
import { useApiResource } from '../../../../settings/use-api-resource'

const GROUP_FALLBACK_NAME = 'This group'

export default function GroupSandboxScreen() {
  const { api } = useAuth()
  const { groupId } = useLocalSearchParams<{ groupId: string }>()
  const { state, data, reload } = useApiResource({
    load: () =>
      api === undefined
        ? Promise.resolve<readonly LayeredSettingLayer[] | null>(null)
        : api.groupResources.layeredSettings.query({ groupId }).then((body) => body.layers),
    deps: [api, groupId],
  })

  const handleSave = async (values: Record<string, string | null>) => {
    if (api === undefined) return
    await api.groupResources.patchSettings.mutate({ groupId, values })
    reload()
  }

  const layers = data ?? []
  const saved = sandboxOfValues(ownValuesOf({ layers, own: EConfigLayer.Group }))
  const name =
    layers.find((entry) => entry.layer === EConfigLayer.Group)?.owner.name ?? GROUP_FALLBACK_NAME

  return (
    <SettingsScroll>
      <StatusRows
        state={data === null ? state : EResourceState.Ready}
        onRetry={reload}
        failure="The group sandbox settings could not be loaded."
      />
      {data === null ? null : (
        <>
          <LayeredSandboxSections
            layers={layers}
            own={{
              layer: EConfigLayer.Group,
              name,
              scope: { kind: ESettingsScopeKind.Group, groupId },
              size: saved.size,
              diskGb: saved.diskGb,
            }}
            onSaveSize={(size) => handleSave(sizeSettingValuesOf(size))}
            onSaveDisk={(diskGb) => handleSave(diskSettingValuesOf(diskGb))}
            onSaveSandboxType={(type) => handleSave(sandboxTypeSettingValuesOf(type))}
          />
          <SandboxUsageSection viewer={{ kind: ESettingsScopeKind.Group, groupId }} />
        </>
      )}
    </SettingsScroll>
  )
}
