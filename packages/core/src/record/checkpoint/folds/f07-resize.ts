import type { PodResizeOpen } from '../../../pod/pod-resize-state'
import { isCached, type StepInput } from '../types'

export type ResizeFold = { open: PodResizeOpen | undefined; maxSettled: number | undefined }

export const initial: ResizeFold = { open: undefined, maxSettled: undefined }

export const step = (fold: ResizeFold, input: StepInput): ResizeFold => {
  if (!isCached(input)) return fold
  const { event } = input
  if (event.type === 'pod-resize-started') {
    const { generation, vcpus, memoryGb } = event
    if (generation === undefined || vcpus === undefined || memoryGb === undefined) return fold
    return {
      ...fold,
      open: {
        generation,
        vcpus,
        memoryGb,
        ...(event.diskGb === undefined ? {} : { diskGb: event.diskGb }),
        startedAt: Date.parse(event.at),
      },
    }
  }
  if (event.type !== 'pod-resized' || event.generation === undefined) return fold
  const { generation } = event
  const open = fold.open !== undefined && generation >= fold.open.generation ? undefined : fold.open
  return { open, maxSettled: Math.max(fold.maxSettled ?? generation, generation) }
}

export const openPodResizeOfFold = (fold: ResizeFold): PodResizeOpen | undefined => fold.open

export const resizeSettledInFold = (args: { fold: ResizeFold; generation: number }): boolean =>
  args.fold.maxSettled !== undefined && args.fold.maxSettled >= args.generation
