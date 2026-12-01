import { BadRequestException } from '@nestjs/common'
import { agent37MaxDiskGbOf, type PodShape } from '@dltech/atlas-core'

export const assertDiskWithinShapeLimit = (args: {
  shape: PodShape
  requestedDiskGb: number | undefined
  podDiskGb: number | undefined
}): void => {
  const maxGb = agent37MaxDiskGbOf(args.shape)
  const label = `${args.shape.vcpus} vCPU / ${args.shape.memoryGb} GB`
  if (args.requestedDiskGb !== undefined && args.requestedDiskGb > maxGb) {
    throw new BadRequestException(
      `${label} allows at most ${maxGb} GB of disk; ${args.requestedDiskGb} GB was requested`,
    )
  }
  if (args.podDiskGb !== undefined && args.podDiskGb > maxGb) {
    throw new BadRequestException(
      `${label} allows at most ${maxGb} GB of disk; the pod has ${args.podDiskGb} GB and a disk never shrinks`,
    )
  }
}
