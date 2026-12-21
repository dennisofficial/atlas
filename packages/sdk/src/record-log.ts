import { chainHash, GENESIS_HASH, type RecordEvent } from '@dltech/atlas-core'
import type { z } from 'zod'

const prevHashOf = (event: unknown): string | undefined => {
  if (typeof event !== 'object' || event === null) return undefined
  const prevHash = (event as { prevHash?: unknown }).prevHash
  return typeof prevHash === 'string' ? prevHash : undefined
}

/**
 * Parse stored rows into the record log. With `after` set, the first row's own `prevHash` seeds the
 * chain, so a reader after a cursor verifies every link that follows without reading from genesis.
 */
export const recordLogOf = (args: {
  schema: z.ZodType<RecordEvent>
  events: readonly unknown[]
  after?: number | undefined
}): readonly RecordEvent[] => {
  const first = args.events[0]
  let prevHash = (args.after ?? 0) > 0 ? (prevHashOf(first) ?? GENESIS_HASH) : GENESIS_HASH
  const log: RecordEvent[] = []
  for (const event of args.events) {
    if (typeof event !== 'object' || event === null) continue
    const parsed = args.schema.safeParse({ ...event, epoch: 0, prevHash })
    if (!parsed.success) continue
    log.push(parsed.data)
    prevHash = chainHash(parsed.data)
  }
  return log
}
