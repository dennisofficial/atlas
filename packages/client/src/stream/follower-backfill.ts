import { recordEventSchema, type RecordEvent, type VisibilityState } from '@dltech/atlas-core'
import type { z } from 'zod'

import { readEventRange, type OlderFetch } from './session-older'

export const BACKFILL_RANGE = 1_000

export const BACKFILL_REQUESTS_PER_RANGE = 1_000

export type BackfillRange = { events: readonly RecordEvent[]; fromSeq: number }

export type FollowerBackfill = {
  start(): void
  close(): void
}

export const createFollowerBackfill = (args: {
  sessionId: string
  fetchOlder?: OlderFetch | undefined
  eventSchema?: z.ZodType<RecordEvent> | undefined
  visibilityOf: () => VisibilityState
  completeFromOf: () => number | undefined
  onRange: (range: BackfillRange) => void
}): FollowerBackfill => {
  let running = false
  let closed = false
  let generation = 0

  const run = async (): Promise<void> => {
    for (;;) {
      if (closed) return
      const seen = generation
      const fetchOlder = args.fetchOlder
      const from = args.completeFromOf()
      if (fetchOlder === undefined || from === undefined || from <= 1) return
      const afterSeq = Math.max(0, from - 1 - BACKFILL_RANGE)
      const range = await readEventRange({
        fetchOlder: (input) => fetchOlder({ ...input, sessionId: args.sessionId }),
        afterSeq,
        beforeSeq: from,
        limit: BACKFILL_RANGE,
        budget: BACKFILL_REQUESTS_PER_RANGE,
        eventSchema: args.eventSchema ?? recordEventSchema,
        visibility: args.visibilityOf(),
      })
      if (closed) return
      if (!range.complete) return
      if (seen !== generation || args.completeFromOf() !== from) continue
      args.onRange({ events: range.events, fromSeq: afterSeq + 1 })
    }
  }

  const start = (): void => {
    closed = false
    const from = args.completeFromOf()
    if (from === undefined || from <= 1) return
    generation += 1
    if (running) return
    running = true
    void run().finally(() => {
      running = false
    })
  }

  return {
    start,
    close: () => {
      closed = true
    },
  }
}
