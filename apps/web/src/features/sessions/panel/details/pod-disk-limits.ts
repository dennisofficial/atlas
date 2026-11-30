import {
  agent37MaxDiskGbOf,
  agent37ShapesForDiskGb,
  podShapeEquals,
  podShapeLabel,
} from '@dltech/atlas-core'
import type { PodShape, UnavailablePodShape } from '@dltech/atlas-ui/ai/pod-section'

export const podShapesBelowDiskOf = (args: {
  offered: readonly PodShape[]
  diskGb: number | undefined
}): UnavailablePodShape[] => {
  const { offered, diskGb } = args
  if (diskGb === undefined) return []
  const holding = agent37ShapesForDiskGb(diskGb)
  return offered
    .filter((shape) => !holding.some((fits) => podShapeEquals({ left: fits, right: shape })))
    .map((shape) => ({
      shape,
      reason: `Holds at most ${agent37MaxDiskGbOf(shape)} GB of disk. This pod has ${diskGb} GB.`,
    }))
}

export const podUnavailableShapesOf = (args: {
  reported: readonly UnavailablePodShape[]
  offered: readonly PodShape[]
  diskGb: number | undefined
}): readonly UnavailablePodShape[] => {
  const byDisk = podShapesBelowDiskOf(args).filter(
    (entry) =>
      !args.reported.some((known) => podShapeEquals({ left: known.shape, right: entry.shape })),
  )
  return byDisk.length === 0 ? args.reported : [...args.reported, ...byDisk]
}

export const podDiskUnavailableReasonOf = (args: {
  shape: PodShape
  diskGb: number
}): string | undefined => {
  const { shape, diskGb } = args
  const maxGb = agent37MaxDiskGbOf(shape)
  if (diskGb <= maxGb) return undefined
  const [fitting] = agent37ShapesForDiskGb(diskGb)
  const needs =
    fitting === undefined
      ? 'No shape holds that much.'
      : `Needs ${podShapeLabel(fitting)} or larger.`
  return `${needs} ${podShapeLabel(shape)} holds at most ${maxGb} GB.`
}

export const podDiskBasisGbOf = (args: {
  diskGb: number | undefined
  sampleLimitGb: number | undefined
  failed: boolean
}): number | undefined => {
  const { diskGb, failed } = args
  const sampleLimitGb =
    args.sampleLimitGb === undefined ? undefined : Math.round(args.sampleLimitGb)
  if (failed) return sampleLimitGb
  if (diskGb === undefined || sampleLimitGb === undefined) return diskGb ?? sampleLimitGb
  return Math.max(diskGb, sampleLimitGb)
}
