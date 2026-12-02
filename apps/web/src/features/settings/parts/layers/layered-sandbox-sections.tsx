'use client'

import { ESandboxType } from '@dltech/atlas-core'
import {
  inheritedSandboxTypeOf,
  ownSandboxTypeOf,
  ownValuesOf,
  SANDBOX_DISK_DESCRIPTION,
  SANDBOX_DISK_OPTIONS,
  SANDBOX_DISK_TITLE,
  SANDBOX_SIZE_DESCRIPTION,
  SANDBOX_SIZE_TITLE,
  SANDBOX_TYPE_DESCRIPTION,
  SANDBOX_TYPE_OPTIONS,
  SANDBOX_TYPE_TITLE,
  sandboxSourcesOf,
  sizeKeyOf,
  sizeValueToSave,
  type ISandboxOwner,
  type ISandboxSize,
} from '@dltech/atlas-client/settings'
import { AGENT37_SIZE_OPTIONS, type LayeredSettingLayer } from '@dltech/atlas-wire/web'

import { EChoiceControl } from '../../layout/choice-control'
import { LayeredChoiceSection } from './layered-choice-section'
import { sandboxTypeSourceOf } from './sandbox-type-source'

const sandboxTypeOfKey = (key: string): ESandboxType =>
  key === ESandboxType.Performance ? ESandboxType.Performance : ESandboxType.Vm

export function LayeredSandboxSections({
  layers,
  own,
  onSaveSize,
  onSaveDisk,
  onSaveType,
}: {
  layers: readonly LayeredSettingLayer[]
  own: ISandboxOwner
  onSaveSize: (size: ISandboxSize | null) => Promise<unknown>
  onSaveDisk: (diskGb: number | null) => Promise<unknown>
  onSaveType: (type: ESandboxType | null) => Promise<unknown>
}) {
  const sources = sandboxSourcesOf({ layers, own })
  const ownType = ownSandboxTypeOf(ownValuesOf({ layers, own: own.layer }))
  return (
    <>
      <LayeredChoiceSection
        title={SANDBOX_TYPE_TITLE}
        description={SANDBOX_TYPE_DESCRIPTION}
        controlLabel="Sandbox instance type"
        kind={EChoiceControl.Segmented}
        options={SANDBOX_TYPE_OPTIONS}
        savedKey={ownType === null ? null : ownType}
        inheritedKey={inheritedSandboxTypeOf({ layers, own: own.layer })}
        source={sandboxTypeSourceOf({ layers, own: own.layer })}
        onSave={(key) => onSaveType(key === null ? null : sandboxTypeOfKey(key))}
      />
      <LayeredChoiceSection
        title={SANDBOX_SIZE_TITLE}
        description={SANDBOX_SIZE_DESCRIPTION}
        controlLabel="Sandbox size"
        kind={EChoiceControl.Tiles}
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
        title={SANDBOX_DISK_TITLE}
        description={SANDBOX_DISK_DESCRIPTION}
        controlLabel="Sandbox disk"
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
