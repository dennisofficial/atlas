import {
  type PodSectionView,
  type PodShapeOption,
  podDiskUnavailableReasonOf,
  podShapeKey,
  podShapeOptionsOf,
  podUnavailableShapesOf,
} from '@dltech/atlas-session-details'

import type { TDiskOption } from './pod-size-page'

export type TPodSizeOptions = {
  shapes: PodShapeOption[]
  currentShapeKey: string
  disks: TDiskOption[]
}

export const podSizeOptionsOf = ({
  section,
  diskBasisGb,
  diskSizeGb,
  growOptions,
}: {
  section: Pick<PodSectionView, 'shapes' | 'unavailable' | 'shape' | 'pendingShape'>
  diskBasisGb: number | undefined
  diskSizeGb: number | undefined
  growOptions: readonly number[]
}): TPodSizeOptions => {
  const shapes = podShapeOptionsOf({
    shapes: section.shapes,
    unavailable: podUnavailableShapesOf({
      reported: section.unavailable,
      offered: section.shapes,
      diskGb: diskBasisGb,
    }),
    current: section.shape,
    pending: section.pendingShape,
  })
  const currentDiskGb = diskSizeGb === undefined ? undefined : Math.round(diskSizeGb)
  const disks =
    currentDiskGb === undefined
      ? []
      : [
          { diskGb: currentDiskGb, current: true, reason: undefined },
          ...growOptions.map((diskGb) => ({
            diskGb,
            current: false,
            reason: podDiskUnavailableReasonOf({ shape: section.shape, diskGb }),
          })),
        ]
  return {
    shapes,
    currentShapeKey: podShapeKey(section.shape),
    disks: disks.length === 1 ? [] : disks,
  }
}
