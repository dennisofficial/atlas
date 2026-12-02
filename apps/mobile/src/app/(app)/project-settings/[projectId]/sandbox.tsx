import { ESettingsScopeKind, sandboxTypeSettingValuesOf } from '@dltech/atlas-client/settings'
import type { ESandboxType } from '@dltech/atlas-core'
import { EConfigLayer, type LayeredSettingLayer, type ProjectSandbox } from '@dltech/atlas-wire/web'
import { useLocalSearchParams } from 'expo-router'

import { useAuth } from '../../../../auth/auth-provider'
import { EResourceState } from '../../../../settings/api-resource-state'
import { LayeredSandboxSections } from '../../../../settings/sandbox-sections'
import { StatusRows } from '../../../../settings/settings-parts'
import { SettingsScroll } from '../../../../settings/settings-scroll'
import { SetupScriptSection } from '../../../../settings/setup-script-section'
import { useApiResource } from '../../../../settings/use-api-resource'

type ISandboxData = { sandbox: ProjectSandbox; layers: readonly LayeredSettingLayer[] }

const PROJECT_FALLBACK_NAME = 'This project'

export default function ProjectSandboxScreen() {
  const { api } = useAuth()
  const { projectId } = useLocalSearchParams<{ projectId: string }>()
  const { state, data, reload } = useApiResource({
    load: () =>
      api === undefined
        ? Promise.resolve<ISandboxData | null>(null)
        : Promise.all([
            api.projectResources.getSandbox.query({ projectId }),
            api.projectResources.layeredSettings.query({ projectId }),
          ]).then(([sandbox, body]) => ({ sandbox, layers: body.layers })),
    deps: [api, projectId],
  })

  const handleSave = async (patch: Partial<ProjectSandbox>) => {
    if (api === undefined || data === null) return
    await api.projectResources.saveSandbox.mutate({ projectId, ...data.sandbox, ...patch })
    reload()
  }

  const handleSaveType = async (type: ESandboxType | null) => {
    if (api === undefined) return
    await api.projectResources.patchSettings.mutate({
      projectId,
      values: sandboxTypeSettingValuesOf(type),
    })
    reload()
  }

  const sandbox = data?.sandbox
  const layers = data?.layers ?? []
  const name =
    layers.find((entry) => entry.layer === EConfigLayer.Project)?.owner.name ??
    PROJECT_FALLBACK_NAME

  return (
    <SettingsScroll>
      <StatusRows
        state={data === null ? state : EResourceState.Ready}
        onRetry={reload}
        failure="The sandbox settings could not be loaded."
      />
      {sandbox === undefined ? null : (
        <>
          <LayeredSandboxSections
            layers={layers}
            own={{
              layer: EConfigLayer.Project,
              name,
              scope: { kind: ESettingsScopeKind.Project, projectId },
              size:
                sandbox.vcpus === null
                  ? null
                  : { vcpus: sandbox.vcpus, memoryGb: sandbox.memoryGb },
              diskGb: sandbox.diskGb,
            }}
            onSaveSize={(size) =>
              handleSave({ vcpus: size?.vcpus ?? null, memoryGb: size?.memoryGb ?? null })
            }
            onSaveDisk={(diskGb) => handleSave({ diskGb })}
            onSaveSandboxType={handleSaveType}
          />
          <SetupScriptSection
            key={`script-${sandbox.setupScript}`}
            saved={sandbox.setupScript}
            onSave={(setupScript) => handleSave({ setupScript })}
          />
        </>
      )}
    </SettingsScroll>
  )
}
