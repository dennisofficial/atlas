export enum EPodResizeNotice {
  Applied = 'applied',
  Failed = 'failed',
}

export type PodResizeStarted = {
  vcpus: number
  memoryGb: number
  diskGb?: number | undefined
  generation: number
}

export type PodResizeNotice = {
  vcpus: number
  memoryGb: number
  diskGb?: number | undefined
  generation: number
  outcome: EPodResizeNotice
  error?: string | undefined
}

const podDiskResizedLine = (args: { notice: PodResizeNotice; diskGb: number }): string =>
  args.notice.outcome === EPodResizeNotice.Applied
    ? `The pod disk was grown to ${args.diskGb} GB (disk resize). The pod restarted: commands, shells and services that were running stopped. Start again what you still need and continue your work.`
    : `Growing the pod disk to ${args.diskGb} GB failed: ${args.notice.error ?? 'unknown error'}. The pod keeps its previous size.`

export const podResizedLine = (notice: PodResizeNotice): string => {
  if (notice.diskGb !== undefined) return podDiskResizedLine({ notice, diskGb: notice.diskGb })
  return notice.outcome === EPodResizeNotice.Applied
    ? `The pod was resized to ${notice.vcpus} vCPU / ${notice.memoryGb} GB of memory.`
    : `Resizing the pod to ${notice.vcpus} vCPU / ${notice.memoryGb} GB failed: ${notice.error ?? 'unknown error'}. The pod keeps its previous size.`
}
