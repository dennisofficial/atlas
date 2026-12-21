import type { RecordEvent } from '@dltech/atlas-core'

import { readPagesOf } from './record-pages'

type PagesArgs = Parameters<typeof readPagesOf>[0]

export const MAX_READ_SLICES = 4

export type SeqSlice = { afterSeq: number; throughSeq: number }

export const seqSlicesOf = (args: {
  afterSeq: number
  throughSeq: number
  minSliceSeqs: number
  maxSlices: number
}): SeqSlice[] => {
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

export const readSlicesOf = async (
  args: PagesArgs & { throughSeq: number; minSliceSeqs: number; maxSlices?: number },
): Promise<RecordEvent[]> => {
  const slices = seqSlicesOf({
    afterSeq: args.afterSeq,
    throughSeq: args.throughSeq,
    minSliceSeqs: args.minSliceSeqs,
    maxSlices: args.maxSlices ?? MAX_READ_SLICES,
  })
  const reads = await Promise.all(slices.map((slice) => readPagesOf({ ...args, ...slice })))
  return reads.flat()
}
