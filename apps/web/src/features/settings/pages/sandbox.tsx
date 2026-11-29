'use client'

import {
  ESettingsScopeKind,
  sandboxOfValues,
  sizeSettingChangesOf,
} from '@dltech/atlas-client/settings'

import { useCloudSettings } from '@/lib/cloud-settings'

import { QueryPage } from '../data/personal/query-boundary'
import { SandboxUsageCard } from '../parts/layers/sandbox-usage-card'
import { SandboxDiskSection } from '../parts/sandbox-disk-section'
import { SandboxSizeSection } from '../parts/sandbox-size-section'
import { SettingsPage } from '../settings-layout'
import { NotificationsSkeleton } from '../skeletons/agent-skeletons'

const TITLE = 'Sandbox'
const DESCRIPTION =
  'The size and disk of every new sandbox you start. Groups and projects can override them, and the list below shows where.'

export function SandboxPage() {
  const settings = useCloudSettings()
  return (
    <QueryPage
      query={settings.query}
      title={TITLE}
      description={DESCRIPTION}
      skeleton={<NotificationsSkeleton />}
    >
      {(values) => {
        const saved = sandboxOfValues(values)
        return (
          <SettingsPage title={TITLE} description={DESCRIPTION}>
            <SandboxSizeSection
              key={`size-${String(saved.size?.vcpus)}-${String(saved.size?.memoryGb)}`}
              value={saved.size}
              onSave={(size) => settings.save(sizeSettingChangesOf(size))}
            />
            <SandboxDiskSection
              key={`disk-${String(saved.diskGb)}`}
              value={saved.diskGb}
              onSave={(diskGb) => settings.save({ 'sandbox.diskGb': diskGb })}
            />
            <SandboxUsageCard viewer={{ kind: ESettingsScopeKind.Personal }} />
          </SettingsPage>
        )
      }}
    </QueryPage>
  )
}
