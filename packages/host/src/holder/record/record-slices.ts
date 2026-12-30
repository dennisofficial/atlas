import { visibleSegments, type RecordEvent, type VisibilityState } from '@dltech/atlas-core'

import { readPagesOf } from './record-pages'

type PagesArgs = Parameters<typeof readPagesOf>[0]

export const MAX_READ_SLICES = 4

export type SeqSlice = { afterSeq: number; throughSeq: number }

type SlicePlan = SeqSlice & { minSliceSeqs: number; maxSlices: number }

export const seqSlicesOf = (args: SlicePlan): SeqSlice[] => {
  const span = args.throughSeq - args.afterSeq
  if (span <= 0) return [{ afterSeq: args.afterSeq, throughSeq: args.throughSeq }]
  const count = Math.max(
    1,
    Math.min(args.maxSlices, Math.ceil(span / Math.max(1, args.minSliceSeqs))),
  )
  const width = Math.ceil(span / count)
  const slices: SeqSlice[] = []
  for (let afterSeq = args.afterSeq; afterSeq < args.throughSeq; afterSeq += width) {
    slices.push({ afterSeq, throughSeq: Math.min(args.throughSeq, afterSeq + width) })
  }
  return slices
}

const lastSummarisedSeqOf = (args: SlicePlan & { visibility: VisibilityState }): number => {
  const fullyVisible = visibleSegments({
    state: args.visibility,
    fromSeq: args.afterSeq + 1,
    throughSeq: args.throughSeq,
  }).filter((segment) => segment.onlyTypes === undefined)
  let seqs = 0
  const live = fullyVisible.find((segment) => {
    seqs += segment.throughSeq - segment.fromSeq + 1
    return seqs >= args.minSliceSeqs
  })
  const start = live ?? fullyVisible.at(-1)
  return start === undefined ? args.afterSeq : start.fromSeq - 1
}

export const liveSlicesOf = (args: SlicePlan & { visibility: VisibilityState }): SeqSlice[] => {
  const summarised = { afterSeq: args.afterSeq, throughSeq: lastSummarisedSeqOf(args) }
  if (summarised.throughSeq - args.afterSeq < args.minSliceSeqs) return seqSlicesOf(args)
  return [summarised, ...seqSlicesOf({ ...args, afterSeq: summarised.throughSeq })]
}

export const readSlicesOf = async (
  args: PagesArgs & {
    throughSeq: number
    minSliceSeqs: number
    maxSlices?: number
    visibility?: VisibilityState | undefined
  },
): Promise<RecordEvent[]> => {
  const { visibility } = args
  const plan = {
    afterSeq: args.afterSeq,
    throughSeq: args.throughSeq,
    minSliceSeqs: args.minSliceSeqs,
    maxSlices: args.maxSlices ?? MAX_READ_SLICES,
  }
  const slices =
    visibility === undefined ? seqSlicesOf(plan) : liveSlicesOf({ ...plan, visibility })
  const reads = await Promise.all(slices.map((slice) => readPagesOf({ ...args, ...slice })))
  return reads.flat()
}
