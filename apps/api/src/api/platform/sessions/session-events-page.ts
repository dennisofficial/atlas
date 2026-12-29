import { canonicalJson, type RecordEvent } from '@dltech/atlas-core'

import { clientEventOf } from '../../../agent'

export const EVENTS_DEFAULT_MAX_BYTES = 2_000_000
const EVENTS_HARD_CEILING_BYTES = 3_500_000
export const BLOB_READ_DEFAULT_LENGTH = 1_000_000

export const toPageEvent = (stored: RecordEvent): Record<string, unknown> => {
  const event = clientEventOf(stored)
  const bytes = Buffer.byteLength(canonicalJson(event), 'utf8')
  if (bytes <= EVENTS_HARD_CEILING_BYTES) return event as Record<string, unknown>
  return { seq: event.seq, type: event.type, oversized: { bytes } }
}
