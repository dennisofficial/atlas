import { CALL_CLOSING_TYPES, CALL_TYPES } from '@dltech/atlas-core'

import { SeqConflictError, type ReadEventsParams, type StoredEvent } from '../../port'
import { bisectAfter } from './memory-helpers'
import type { State } from './memory-state'

export const insertEventsIn = (params: { state: State; rows: readonly StoredEvent[] }): void => {
  for (const row of params.rows) {
    const log = params.state.events.get(row.threadId)
    const last = log?.[log.length - 1]
    if (log === undefined || params.state.eventIds.has(row.id) || (last && last.seq >= row.seq)) {
      throw new SeqConflictError()
    }
    log.push(row)
    params.state.eventIds.add(row.id)
  }
}

export const readOpenCallSeqsIn = (params: {
  state: State
  threadId: string
  throughSeq: number
}): number[] => {
  const rows = readEventsIn({ ...params, afterSeq: 0, limit: Infinity, onlyTypes: CALL_TYPES })
  const marks = rows.map((row) => ({ row, callId: String(JSON.parse(row.canonical).callId) }))
  const closing: ReadonlySet<string> = new Set(CALL_CLOSING_TYPES)
  const closed = new Set(marks.flatMap((mark) => (closing.has(mark.row.type) ? [mark.callId] : [])))
  return marks.filter((mark) => !closed.has(mark.callId)).map((mark) => mark.row.seq)
}

export const readEventsIn = (params: { state: State } & ReadEventsParams): StoredEvent[] => {
  const log = params.state.events.get(params.threadId) ?? []
  const out: StoredEvent[] = []
  for (
    let index = bisectAfter({ rows: log, afterSeq: params.afterSeq });
    index < log.length;
    index += 1
  ) {
    const row = log[index] as StoredEvent
    if (row.seq > params.throughSeq || out.length >= params.limit) break
    if (params.onlySeqs !== undefined && !params.onlySeqs.includes(row.seq)) continue
    if (params.onlyTypes !== undefined && !params.onlyTypes.includes(row.type)) continue
    if (params.excludeTypes?.includes(row.type) === true) continue
    out.push(row)
  }
  return out
}
