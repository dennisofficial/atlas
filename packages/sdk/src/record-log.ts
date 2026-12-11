import { chainHash, GENESIS_HASH, type RecordEvent } from '@dltech/atlas-core'
import type { z } from 'zod'

export const recordLogOf = (args: {
  schema: z.ZodType<RecordEvent>
  events: readonly unknown[]
}): readonly RecordEvent[] => {
  let prevHash = GENESIS_HASH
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
