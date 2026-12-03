import { recordEventSchema, type RecordEvent } from '@dltech/atlas-core'
import type { z } from 'zod'

import { readEventRange, type OlderPageFetch } from './session-older'
import type { SessionWindow } from './session-window'

export const THROUGH_FETCH_LIMIT = 1_000

export const THROUGH_MAX_REQUESTS = 40

export type ThroughLoaderArgs = {
  sessionId: string
  windowOf: () => SessionWindow
  extend: (visible: readonly RecordEvent[]) => void
  fetchOlder?: OlderPageFetch | undefined
  eventSchema?: z.ZodType<RecordEvent> | undefined
}

export const createThroughLoader = (
  args: ThroughLoaderArgs,
): ((seq: number) => Promise<number>) => {
  let inFlight: Promise<number> | undefined
  const eventSchema = args.eventSchema ?? recordEventSchema

  const run = async (target: number): Promise<number> => {
    const fetchOlder = args.fetchOlder
    if (fetchOlder === undefined) return 0
    let loaded = 0
    let remaining = THROUGH_MAX_REQUESTS
    let boundary = args.windowOf().events[0]?.seq
    while (remaining > 0 && boundary !== undefined && boundary > target && boundary > 1) {
      const afterSeq = Math.max(0, boundary - THROUGH_FETCH_LIMIT)
      const range = await readEventRange({
        fetchOlder,
        afterSeq,
        beforeSeq: boundary,
        limit: THROUGH_FETCH_LIMIT,
        budget: remaining,
        eventSchema,
        visibility: args.windowOf().visibility,
      })
      remaining -= range.requests
      if (range.events.length > 0) {
        args.extend(range.events)
        loaded += range.events.length
      }
      if (!range.complete) return loaded
      boundary = afterSeq + 1
      if (afterSeq <= target) return loaded
    }
    return loaded
  }

  return (seq) => {
    if (inFlight !== undefined) return inFlight
    const current = run(seq).catch(() => 0)
    inFlight = current
    void current.finally(() => {
      if (inFlight === current) inFlight = undefined
    })
    return current
  }
}
