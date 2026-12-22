import { chainHash, GENESIS_HASH, type RecordEvent } from '@dltech/atlas-core'
import type { z } from 'zod'

import { SdkInputError } from './errors'

const prevHashOf = (event: unknown): string | undefined => {
  if (typeof event !== 'object' || event === null) return undefined
  const prevHash = (event as { prevHash?: unknown }).prevHash
  return typeof prevHash === 'string' ? prevHash : undefined
}

const seqOf = (event: unknown): number | undefined => {
  if (typeof event !== 'object' || event === null) return undefined
  const seq = (event as { seq?: unknown }).seq
  return typeof seq === 'number' && Number.isSafeInteger(seq) ? seq : undefined
}

const mismatch = (what: string): never => {
  throw new SdkInputError(`Stored history is not a continuous chain: ${what}`)
}

/**
 * Parse stored rows into the record log. With `after` set, the first row's own `prevHash` seeds the
 * chain and every later stored link and sequence must agree with it, so damage is reported instead
 * of repaired. Rows from a log written before `prevHash` existed are chained as they always were.
 */
export const recordLogOf = (args: {
  schema: z.ZodType<RecordEvent>
  events: readonly unknown[]
  after?: number | undefined
}): readonly RecordEvent[] => {
  const first = args.events[0]
  const anchored = (args.after ?? 0) > 0 && prevHashOf(first) !== undefined
  let prevHash = anchored ? (prevHashOf(first) ?? GENESIS_HASH) : GENESIS_HASH
  let nextSeq = anchored ? seqOf(first) : undefined
  const log: RecordEvent[] = []
  for (const event of args.events) {
    if (typeof event !== 'object' || event === null) continue
    if (anchored) {
      const seq = seqOf(event)
      const stored = prevHashOf(event)
      if (stored !== undefined && stored !== prevHash) mismatch(`predecessor at seq ${String(seq)}`)
      if (seq !== undefined && nextSeq !== undefined && seq !== nextSeq)
        mismatch(`sequence ${String(seq)} where ${String(nextSeq)} was expected`)
      if (seq !== undefined) nextSeq = seq + 1
    }
    const parsed = args.schema.safeParse({ ...event, epoch: 0, prevHash })
    if (!parsed.success) continue
    log.push(parsed.data)
    prevHash = chainHash(parsed.data)
  }
  return log
}
