'use client'

import { ToggleGroup, ToggleGroupItem } from '@dltech/atlas-ui/components/toggle-group'

import type { SettingValues } from '@/lib/cloud-settings'

import { appearanceChanges, appearanceFrom } from '../data/personal/interface-settings'
import { QueryPage } from '../data/personal/query-boundary'
import { AppearanceSkeleton } from '../skeletons/agent-skeletons'
import { useCloudSettings } from '@/lib/cloud-settings'
import { useAutosaveSettings } from '../data/personal/use-autosave-settings'
import { SaveStatus } from '../layout/save-status'
import { EFileIconStyle } from '../fixtures/settings-interface'
import { SettingsPage, SettingsRow, SettingsSection } from '../settings-layout'

const TITLE = 'Appearance'

export function AppearancePage() {
  const settings = useCloudSettings()
  return (
    <QueryPage query={settings.query} title={TITLE} skeleton={<AppearanceSkeleton />}>
      {(values) => <AppearanceEditor values={values} save={settings.save} />}
    </QueryPage>
  )
}

function AppearanceEditor({
  values,
  save,
}: {
  values: SettingValues
  save: (changes: Record<string, string | number | boolean | null>) => Promise<void>
}) {
  const { value, setValue, status } = useAutosaveSettings({
    values,
    fromValues: appearanceFrom,
    toChanges: appearanceChanges,
    save,
  })

  const handleFileIconsChange = (next: string[]) => {
    const fileIcons = next.find(
      (item) => item === EFileIconStyle.Monochrome || item === EFileIconStyle.Color,
    )
    if (fileIcons === EFileIconStyle.Monochrome || fileIcons === EFileIconStyle.Color) {
      setValue({ ...value, fileIcons })
    }
  }

  return (
    <SettingsPage actions={<SaveStatus status={status} />}>
      <SettingsSection title="Display" description="How file trees render.">
        <SettingsRow
          title="File icons"
          description="Icons in file trees. Colour uses each file type's brand colour."
          control={
            <ToggleGroup
              variant="outline"
              size="sm"
              spacing={0}
              value={[value.fileIcons]}
              onValueChange={handleFileIconsChange}
              aria-label="File icons"
            >
              <ToggleGroupItem value={EFileIconStyle.Monochrome}>Monochrome</ToggleGroupItem>
              <ToggleGroupItem value={EFileIconStyle.Color}>Colour</ToggleGroupItem>
            </ToggleGroup>
          }
        />
      </SettingsSection>
    </SettingsPage>
  )
}
