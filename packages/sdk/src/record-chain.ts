import {
  chainHash,
  eventBodySchema,
  eventEnvelopeSchema,
  GENESIS_HASH,
  stampEvent,
  type Event,
  type EventBody,
  type EventEnvelope,
  type RecordEvent,
} from '@dltech/atlas-core'
import type { z } from 'zod'

import type { StoredEvent } from './store'

export const seqOf = (row: unknown): number | undefined => {
  if (typeof row !== 'object' || row === null) return undefined
  const seq = (row as { seq?: unknown }).seq
  return typeof seq === 'number' ? seq : undefined
}

export const envelopeOf = (row: unknown): EventEnvelope | undefined => {
  const parsed = eventEnvelopeSchema.safeParse(row)
  return parsed.success ? parsed.data : undefined
}

export const typeOf = (draft: unknown): string => {
  if (typeof draft === 'object' && draft !== null && 'type' in draft) {
    const type = (draft as { type?: unknown }).type
    if (typeof type === 'string') return type
  }
  return 'unknown'
}

export const bodyOf = (row: unknown): EventBody | undefined => {
  const body = eventBodySchema.safeParse(row)
  return body.success ? body.data : undefined
}

export const coreEventsOf = (rows: readonly unknown[]): Event[] => {
  const events: Event[] = []
  for (const row of rows) {
    const envelope = envelopeOf(row)
    const body = bodyOf(row)
    if (envelope === undefined || body === undefined) continue
    events.push(stampEvent({ draft: body, envelope }))
  }
  return events
}

const hashOf = (row: unknown, schema: z.ZodType<RecordEvent> | undefined): string => {
  const parsed = schema?.safeParse(row)
  return chainHash((parsed?.success === true ? parsed.data : row) as never)
}

/** Chain rows onto `prevHash` without touching stored state, and report the hash the last one has. */
export const chainOfRows = (args: {
  rows: readonly StoredEvent[]
  prevHash?: string | undefined
  schema?: z.ZodType<RecordEvent> | undefined
}): { rows: StoredEvent[]; hash: string } => {
  let hash = args.prevHash ?? GENESIS_HASH
  const chained = args.rows.map((row) => {
    const next = { ...row, epoch: 0, prevHash: hash }
    hash = hashOf(next, args.schema)
    return next
  })
  return { rows: chained, hash }
}

/**
 * The running hash of every stored row, read exactly as `recordLogOf` reads it: the row's own
 * stored `prevHash` is ignored, and a row the current schema cannot project still advances it. A
 * writer resuming a log chains its next row from this, so a removed plugin's row stays its
 * predecessor.
 */
export const storedChainOf = (rows: readonly unknown[]): string =>
  rows.reduce<string>(
    (hash, row) => chainHash({ ...(row as object), epoch: 0, prevHash: hash } as never),
    GENESIS_HASH,
  )
