import {
  recordEventSchema,
  transcriptWithin,
  type RecordEvent,
  type VisibilityState,
} from '@dltech/atlas-core'
import type { z } from 'zod'

import type { OlderEventsPage, StreamTransport } from './stream-ports'

export const OLDER_FETCH_LIMIT = 400

export const OLDER_FETCH_REQUESTS = 8

export type OlderFetch = (input: {
  sessionId: string
  afterSeq: number
  limit: number
}) => Promise<OlderEventsPage>

export const fetchOlderOf = (args: {
  transport: StreamTransport
  threadId: string | undefined
}): { fetchOlder?: OlderFetch } => {
  const events = args.transport.events
  if (events === undefined) return {}
  const threadId = args.threadId
  return {
    fetchOlder: (input) => events({ ...input, ...(threadId === undefined ? {} : { threadId }) }),
  }
}

export type OlderPageFetch = (input: {
  afterSeq: number
  limit: number
}) => Promise<OlderEventsPage>

export type OlderFetchArgs = {
  fetchOlder: OlderPageFetch
  beforeSeq: number
  count: number
  visibility: VisibilityState
  eventSchema?: z.ZodType<RecordEvent> | undefined
}

const transcriptBetween = (args: {
  page: OlderEventsPage
  afterSeq: number
  beforeSeq: number
  eventSchema: z.ZodType<RecordEvent>
  visibility: VisibilityState
}): RecordEvent[] =>
  transcriptWithin({
    state: args.visibility,
    events: args.page.events.flatMap((raw) => {
      const parsed = args.eventSchema.safeParse(raw)
      if (!parsed.success) return []
      if (parsed.data.seq <= args.afterSeq || parsed.data.seq >= args.beforeSeq) return []
      return [parsed.data]
    }),
  })

export type OlderScan = { events: readonly RecordEvent[]; floor: number }

export type RangeRead = { events: RecordEvent[]; complete: boolean; requests: number }

export const readEventRange = async (args: {
  fetchOlder: OlderPageFetch
  afterSeq: number
  beforeSeq: number
  limit: number
  budget: number
  eventSchema: z.ZodType<RecordEvent>
  visibility: VisibilityState
}): Promise<RangeRead> => {
  const events: RecordEvent[] = []
  let cursor = args.afterSeq
  let requests = 0
  while (requests < args.budget) {
    requests += 1
    const page = await args
      .fetchOlder({ afterSeq: cursor, limit: args.limit })
      .catch(() => undefined)
    if (page === undefined) return { events, complete: false, requests }
    events.push(
      ...transcriptBetween({
        page,
        afterSeq: cursor,
        beforeSeq: args.beforeSeq,
        eventSchema: args.eventSchema,
        visibility: args.visibility,
      }),
    )
    const next = page.next
    if (next === undefined || next >= args.beforeSeq - 1)
      return { events, complete: true, requests }
    if (next <= cursor) return { events, complete: false, requests }
    cursor = next
  }
  return { events, complete: false, requests }
}

export const olderOverHttp = async (args: OlderFetchArgs): Promise<OlderScan> => {
  const eventSchema = args.eventSchema ?? recordEventSchema
  const collected: RecordEvent[] = []
  let boundary = args.beforeSeq
  let remaining = OLDER_FETCH_REQUESTS
  while (remaining > 0 && collected.length < args.count && boundary > 1) {
    const afterSeq = Math.max(0, boundary - 1 - OLDER_FETCH_LIMIT)
    const range = await readEventRange({
      fetchOlder: args.fetchOlder,
      afterSeq,
      beforeSeq: boundary,
      limit: OLDER_FETCH_LIMIT,
      budget: remaining,
      eventSchema,
      visibility: args.visibility,
    })
    remaining -= range.requests
    if (!range.complete) break
    collected.unshift(...range.events)
    boundary = afterSeq + 1
  }
  return { events: collected.slice(-args.count), floor: Math.min(boundary, args.beforeSeq) }
}
