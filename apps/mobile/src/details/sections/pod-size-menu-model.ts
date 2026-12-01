import type { PodShape } from '@dltech/atlas-session-details'

import type { TPodSizeOptions } from './pod-size-options'

export type TPodSizeMenuShape = {
  key: string
  label: string
  checked: boolean
  disabled: boolean
  shape: PodShape
}

export type TPodSizeMenuDisk = {
  key: string
  label: string
  checked: boolean
  disabled: boolean
  diskGb: number
}

export type TPodSizeMenu = {
  shapes: TPodSizeMenuShape[]
  disks: TPodSizeMenuDisk[]
}

const labelWithReason = ({ label, reason }: { label: string; reason: string | undefined }) =>
  reason === undefined ? label : `${label} (${reason})`

export const podSizeMenuOf = (options: TPodSizeOptions): TPodSizeMenu => ({
  shapes: options.shapes.map((option) => ({
    key: option.key,
    label: labelWithReason({ label: option.label, reason: option.reason }),
    checked: option.key === options.currentShapeKey,
    disabled: option.disabled,
    shape: option.shape,
  })),
  disks: options.disks.map((disk) => ({
    key: `disk-${disk.diskGb}`,
    label: labelWithReason({ label: `${disk.diskGb} GB`, reason: disk.reason }),
    checked: disk.current,
    disabled: disk.reason !== undefined,
    diskGb: disk.diskGb,
  })),
})
