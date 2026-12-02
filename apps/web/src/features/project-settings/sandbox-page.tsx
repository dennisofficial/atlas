'use client'

import { useState } from 'react'
import { ArrowUpRightIcon } from 'lucide-react'

import { ESandboxType } from '@dltech/atlas-core'
import { sandboxTypeSettingValuesOf } from '@dltech/atlas-client/settings'
import { Badge } from '@dltech/atlas-ui/components/badge'
import { Button } from '@dltech/atlas-ui/components/button'
import { CardRow } from '@dltech/atlas-ui/components/card'
import { Textarea } from '@dltech/atlas-ui/components/textarea'

import { QueryGate } from '@/features/settings/data/shared/query-gate'
import { useSettingLayers } from '@/features/settings/data/shared/use-layers'
import { LayeredSandboxSections } from '@/features/settings/parts/layers/layered-sandbox-sections'
import { useSettingsScope } from '@/features/settings/scope/settings-scope'
import { EConfigLayer } from '@dltech/atlas-wire/web'
import { ESettingsScopeKind } from '@dltech/atlas-client/settings'
import { EQueryState } from '@/lib/use-cloud-query'
import { SandboxPageSkeleton } from './project-skeletons'
import { runAction } from '@/features/settings/data/shared/run-action'

import { useProjectContext } from './data/project-context'
import { useProjectSettings } from './data/use-project-settings'
import { useSandbox } from './data/use-sandbox'
import { SettingsSection, UnsavedHint } from '@/features/settings/settings-layout'

function DocsBadge() {
  return (
    <Badge variant="outline" render={<a href="https://github.com/dennisofficial/atlas" />}>
      Docs
      <ArrowUpRightIcon data-icon="inline-end" />
    </Badge>
  )
}

function SetupScript({
  saved,
  onSave,
}: {
  saved: string
  onSave: (script: string) => Promise<boolean>
}) {
  const [script, setScript] = useState(saved)
  const [saving, setSaving] = useState(false)
  const dirty = script !== saved
  const handleSave = async () => {
    setSaving(true)
    await onSave(script)
    setSaving(false)
  }
  return (
    <SettingsSection
      title="Setup script"
      description="Runs once per sandbox after the repository is cloned, before the agent starts."
      actions={<DocsBadge />}
      footer={
        dirty ? (
          <>
            <UnsavedHint visible />
            <Button variant="ghost" size="sm" onClick={() => setScript(saved)}>
              Discard
            </Button>
            <Button size="sm" disabled={saving} onClick={() => void handleSave()}>
              Save
            </Button>
          </>
        ) : undefined
      }
    >
      <CardRow>
        <Textarea
          aria-label="Setup script"
          spellCheck={false}
          className="min-h-32 font-mono text-xs md:text-xs"
          value={script}
          onChange={(event) => setScript(event.target.value)}
        />
      </CardRow>
    </SettingsSection>
  )
}

export function SandboxPage() {
  const { projectId, project } = useProjectContext()
  const scope = useSettingsScope()
  const { query, save } = useSandbox(projectId)
  const projectSettings = useProjectSettings(projectId)
  const layers = useSettingLayers(scope)
  return (
    <QueryGate query={query} label="sandbox settings" skeleton={<SandboxPageSkeleton />}>
      {(sandbox) => {
        const handleSave = (patch: Partial<typeof sandbox>) => save({ ...sandbox, ...patch })
        const handleSaveScript = (setupScript: string) =>
          runAction({ work: () => handleSave({ setupScript }), success: 'Setup script saved' })
        return (
          <>
            {layers.state === EQueryState.Ready ? (
              <LayeredSandboxSections
                layers={layers.data}
                own={{
                  layer: EConfigLayer.Project,
                  name: project.name,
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
                onSaveType={async (type: ESandboxType | null) => {
                  await projectSettings.save(sandboxTypeSettingValuesOf(type))
                  layers.reload()
                }}
              />
            ) : (
              <SandboxPageSkeleton />
            )}
            <SetupScript
              key={`script-${sandbox.setupScript}`}
              saved={sandbox.setupScript}
              onSave={handleSaveScript}
            />
          </>
        )
      }}
    </QueryGate>
  )
}
