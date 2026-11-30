'use client'

import { ToggleGroup, ToggleGroupItem } from '@dltech/atlas-ui/components/toggle-group'

import { APPEARANCE_DEFAULTS, EFileIconStyle } from '../fixtures/settings-interface'
import {
  SaveFooter,
  SettingsCard,
  SettingsPage,
  SettingsRow,
  SettingsSection,
} from '../settings-layout'
import { useDraft } from '../use-draft'

export function AppearancePage() {
  const draft = useDraft(APPEARANCE_DEFAULTS)
  const { value, setValue } = draft

  const handleFileIconsChange = (next: string[]) => {
    const fileIcons = next.find(
      (item) => item === EFileIconStyle.Monochrome || item === EFileIconStyle.Color,
    )
    if (fileIcons === EFileIconStyle.Monochrome || fileIcons === EFileIconStyle.Color) {
      setValue({ ...value, fileIcons })
    }
  }

  return (
    <SettingsPage title="Appearance" description="How Atlas looks on this device.">
      <SettingsSection title="Display" description="How file trees render.">
        <SettingsCard
          footer={<SaveFooter dirty={draft.dirty} onDiscard={draft.discard} onSave={draft.save} />}
        >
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
        </SettingsCard>
      </SettingsSection>
    </SettingsPage>
  )
}
