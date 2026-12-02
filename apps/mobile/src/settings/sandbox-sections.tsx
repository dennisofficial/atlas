import {
  SANDBOX_DISK_DESCRIPTION,
  SANDBOX_DISK_OPTIONS,
  SANDBOX_DISK_TITLE,
  SANDBOX_SIZE_DESCRIPTION,
  SANDBOX_SIZE_TITLE,
  SANDBOX_TYPE_DESCRIPTION,
  SANDBOX_TYPE_OPTIONS,
  SANDBOX_TYPE_TITLE,
  type ISandboxOwner,
  type ISandboxSize,
  sandboxSourcesOf,
  sizeKeyOf,
  sizeValueToSave,
} from '@dltech/atlas-client/settings'
import { ESandboxType } from '@dltech/atlas-core'
import { AGENT37_SIZE_OPTIONS, type LayeredSettingLayer } from '@dltech/atlas-wire/web'

import { ChoiceSection, EChoiceControl } from './choice-section'
import { sandboxTypeSourceOf } from './sandbox-type-sources'

const sandboxTypeOfKey = (key: string): ESandboxType =>
  key === ESandboxType.Performance ? ESandboxType.Performance : ESandboxType.Vm

export const LayeredSandboxSections = ({
  layers,
  own,
  onSaveSize,
  onSaveDisk,
  onSaveSandboxType,
}: {
  layers: readonly LayeredSettingLayer[]
  own: ISandboxOwner
  onSaveSize: (size: ISandboxSize | null) => Promise<unknown>
  onSaveDisk: (diskGb: number | null) => Promise<unknown>
  onSaveSandboxType: (type: ESandboxType | null) => Promise<unknown>
}) => {
  const sources = sandboxSourcesOf({ layers, own })
  const type = sandboxTypeSourceOf({ layers, own })
  return (
    <>
      <ChoiceSection
        title={SANDBOX_TYPE_TITLE}
        description={SANDBOX_TYPE_DESCRIPTION}
        kind={EChoiceControl.Segmented}
        options={SANDBOX_TYPE_OPTIONS}
        savedKey={type.ownType}
        inheritedKey={type.inherited}
        source={type.source}
        onSave={(key) => onSaveSandboxType(key === null ? null : sandboxTypeOfKey(key))}
      />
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
