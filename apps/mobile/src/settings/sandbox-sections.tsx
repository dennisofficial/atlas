import {
  SANDBOX_DISK_DESCRIPTION,
  SANDBOX_DISK_OPTIONS,
  SANDBOX_DISK_TITLE,
  SANDBOX_SIZE_DESCRIPTION,
  SANDBOX_SIZE_TITLE,
  type ISandboxOwner,
  type ISandboxSize,
  sandboxSourcesOf,
  sizeKeyOf,
  sizeValueToSave,
} from '@dltech/atlas-client/settings'
import { AGENT37_SIZE_OPTIONS, type LayeredSettingLayer } from '@dltech/atlas-wire/web'

import { ChoiceSection, EChoiceControl } from './choice-section'

export const LayeredSandboxSections = ({
  layers,
  own,
  onSaveSize,
  onSaveDisk,
}: {
  layers: readonly LayeredSettingLayer[]
  own: ISandboxOwner
  onSaveSize: (size: ISandboxSize | null) => Promise<unknown>
  onSaveDisk: (diskGb: number | null) => Promise<unknown>
}) => {
  const sources = sandboxSourcesOf({ layers, own })
  return (
    <>
      <ChoiceSection
        title={SANDBOX_SIZE_TITLE}
        description={SANDBOX_SIZE_DESCRIPTION}
        kind={EChoiceControl.Rows}
        options={AGENT37_SIZE_OPTIONS}
        savedKey={own.size === null ? null : sizeKeyOf(own.size)}
        inheritedKey={sizeKeyOf(sources.inheritedSize)}
        source={sources.size}
        onSave={(key) =>
          onSaveSize(
            key === null ? null : sizeValueToSave({ selected: key, withAccountDefault: false }),
          )
        }
      />
      <ChoiceSection
        title={SANDBOX_DISK_TITLE}
        description={SANDBOX_DISK_DESCRIPTION}
        kind={EChoiceControl.Segmented}
        options={SANDBOX_DISK_OPTIONS}
        savedKey={own.diskGb === null ? null : String(own.diskGb)}
        inheritedKey={String(sources.inheritedDiskGb)}
        source={sources.disk}
        onSave={(key) => onSaveDisk(key === null ? null : Number(key))}
      />
    </>
  )
}
