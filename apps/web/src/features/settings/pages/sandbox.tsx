'use client'

import { DEFAULT_SANDBOX_TYPE, ESandboxType } from '@dltech/atlas-core'
import {
  diskValueToSave,
  ESettingsScopeKind,
  ownSandboxTypeOf,
  SANDBOX_DISK_DESCRIPTION,
  SANDBOX_DISK_OPTIONS,
  SANDBOX_DISK_TITLE,
  SANDBOX_SIZE_DESCRIPTION,
  SANDBOX_SIZE_TITLE,
  SANDBOX_TYPE_DESCRIPTION,
  SANDBOX_TYPE_OPTIONS,
  SANDBOX_TYPE_SETTING_KEY,
  SANDBOX_TYPE_TITLE,
  sandboxOfValues,
  savedDiskValueOf,
  savedSizeValueOf,
  sizeSettingChangesOf,
  sizeValueToSave,
} from '@dltech/atlas-client/settings'
import { AGENT37_SIZE_OPTIONS } from '@dltech/atlas-wire/web'

import { useCloudSettings } from '@/lib/cloud-settings'

import { QueryPage } from '../data/personal/query-boundary'
import { EChoiceControl } from '../layout/choice-control'
import { SandboxUsageCard } from '../parts/layers/sandbox-usage-card'
import { SandboxChoiceSection } from '../parts/sandbox-choice-section'
import { SettingsPage } from '../settings-layout'
import { NotificationsSkeleton } from '../skeletons/agent-skeletons'

const BADGE = 'Default for every project'

export function SandboxPage() {
  const settings = useCloudSettings()
  return (
    <QueryPage query={settings.query} title="Sandbox" skeleton={<NotificationsSkeleton />}>
      {(values) => {
        const saved = sandboxOfValues(values)
        return (
          <SettingsPage>
            <SandboxChoiceSection
              title={SANDBOX_TYPE_TITLE}
              description={SANDBOX_TYPE_DESCRIPTION}
              controlLabel="Sandbox instance type"
              kind={EChoiceControl.Segmented}
              options={SANDBOX_TYPE_OPTIONS}
              value={ownSandboxTypeOf(values) ?? DEFAULT_SANDBOX_TYPE}
              badge={BADGE}
              onSave={(selected) =>
                settings.save({
                  [SANDBOX_TYPE_SETTING_KEY]:
                    selected === ESandboxType.Performance
                      ? ESandboxType.Performance
                      : ESandboxType.Vm,
                })
              }
            />
            <SandboxChoiceSection
              title={SANDBOX_SIZE_TITLE}
              description={SANDBOX_SIZE_DESCRIPTION}
              controlLabel="Sandbox size"
              kind={EChoiceControl.Tiles}
              options={AGENT37_SIZE_OPTIONS}
              value={savedSizeValueOf({ value: saved.size, withAccountDefault: false })}
              badge={BADGE}
              onSave={(selected) =>
                settings.save(
                  sizeSettingChangesOf(sizeValueToSave({ selected, withAccountDefault: false })),
                )
              }
            />
            <SandboxChoiceSection
              title={SANDBOX_DISK_TITLE}
              description={SANDBOX_DISK_DESCRIPTION}
              controlLabel="Sandbox disk"
              kind={EChoiceControl.Segmented}
              options={SANDBOX_DISK_OPTIONS}
              value={savedDiskValueOf({ diskGb: saved.diskGb, withAccountDefault: false })}
              badge={BADGE}
              onSave={(selected) =>
                settings.save({
                  'sandbox.diskGb': diskValueToSave({ selected, withAccountDefault: false }),
                })
              }
            />
            <SandboxUsageCard viewer={{ kind: ESettingsScopeKind.Personal }} />
          </SettingsPage>
        )
      }}
    </QueryPage>
  )
}
