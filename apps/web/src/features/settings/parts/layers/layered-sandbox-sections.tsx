'use client'

import {
  SANDBOX_DISK_DESCRIPTION,
  SANDBOX_DISK_OPTIONS,
  SANDBOX_DISK_TITLE,
  SANDBOX_SIZE_DESCRIPTION,
  SANDBOX_SIZE_TITLE,
  sandboxSourcesOf,
  sizeKeyOf,
  sizeValueToSave,
  type ISandboxOwner,
  type ISandboxSize,
} from '@dltech/atlas-client/settings'
import { AGENT37_SIZE_OPTIONS, type LayeredSettingLayer } from '@dltech/atlas-wire/web'

import { LayeredChoiceSection } from './layered-choice-section'

export function LayeredSandboxSections({
  layers,
  own,
  onSaveSize,
  onSaveDisk,
}: {
  layers: readonly LayeredSettingLayer[]
  own: ISandboxOwner
  onSaveSize: (size: ISandboxSize | null) => Promise<unknown>
  onSaveDisk: (diskGb: number | null) => Promise<unknown>
}) {
  const sources = sandboxSourcesOf({ layers, own })
  return (
    <>
      <LayeredChoiceSection
        key={`size-${own.size === null ? 'inherited' : sizeKeyOf(own.size)}`}
        title={SANDBOX_SIZE_TITLE}
        description={SANDBOX_SIZE_DESCRIPTION}
        controlLabel="Sandbox size"
        controlId="sandbox-size"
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
      <LayeredChoiceSection
        key={`disk-${String(own.diskGb ?? 'inherited')}`}
        title={SANDBOX_DISK_TITLE}
        description={SANDBOX_DISK_DESCRIPTION}
        controlLabel="Sandbox disk"
        controlId="sandbox-disk"
        options={SANDBOX_DISK_OPTIONS}
        savedKey={own.diskGb === null ? null : String(own.diskGb)}
        inheritedKey={String(sources.inheritedDiskGb)}
        source={sources.disk}
        onSave={(key) => onSaveDisk(key === null ? null : Number(key))}
      />
    </>
  )
}
