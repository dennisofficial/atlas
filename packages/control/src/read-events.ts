import type { RecordEvent, RecordEventType, VisibleSegment } from '@dltech/atlas-core'
import { transcriptSegments, visibleSegments } from '@dltech/atlas-core'
import type { z } from 'zod'

import type { BoundedEventRows, ControlTx, StoredEvent, ThreadRow } from './port'
import { decodeStoredEvent, decodeVisibility } from './stored-event'

export type EventReading = boolean | 'transcript'

export type ReadEventsPage = {
  events: RecordEvent[]
  next?: number
  lastHash?: string | undefined
  decodeLater?: (() => RecordEvent[]) | undefined
}

export type ReadEventsTimings = { decodeMs: number }

export const INPUT_POSTED = 'input-posted'

const COMMIT_EXTENSION_PAGE = 64

const endsCommit = (rows: readonly StoredEvent[]): boolean =>
  rows[rows.length - 1]?.type !== INPUT_POSTED

const boundRowsByBytes = (
  rows: readonly StoredEvent[],
  maxBytes: number,
): { kept: StoredEvent[]; stoppedEarly: boolean } => {
  const kept: StoredEvent[] = []
  let bytes = 0
  for (const row of rows) {
    const size = Buffer.byteLength(row.canonical, 'utf8')
    if (kept.length > 0 && bytes + size > maxBytes) return { kept, stoppedEarly: true }
    bytes += size
    kept.push(row)
  }
  return { kept, stoppedEarly: false }
}

export const withHiddenTypes = (params: {
  visible: readonly VisibleSegment[]
  fromSeq: number
  throughSeq: number
  types: readonly RecordEventType[]
}): VisibleSegment[] => {
  const segments: VisibleSegment[] = []
  let next = params.fromSeq
  for (const segment of params.visible) {
    if (segment.fromSeq > next) {
      segments.push({
        fromSeq: next,
        throughSeq: segment.fromSeq - 1,
        onlyTypes: [...params.types],
      })
    }
    segments.push(
      segment.onlyTypes === undefined
        ? segment
        : { ...segment, onlyTypes: [...new Set([...segment.onlyTypes, ...params.types])] },
    )
    next = segment.throughSeq + 1
  }
  if (next <= params.throughSeq) {
    segments.push({ fromSeq: next, throughSeq: params.throughSeq, onlyTypes: [...params.types] })
  }
  return segments
}

const extendPastCommit = async (params: {
  tx: ControlTx
  row: ThreadRow
  throughSeq: number
  rows: StoredEvent[]
}): Promise<StoredEvent[]> => {
  const { tx, row, throughSeq } = params
  const kept = [...params.rows]
  while (!endsCommit(kept)) {
    const last = kept[kept.length - 1]
    if (last === undefined || last.seq >= throughSeq) return kept
    const batch = await tx.readEvents({
      threadId: row.threadId,
      afterSeq: last.seq,
      throughSeq,
      limit: COMMIT_EXTENSION_PAGE,
    })
    if (batch.length === 0) return kept
    for (const stored of batch) {
      kept.push(stored)
      if (endsCommit(kept)) return kept
    }
  }
  return kept
}

const narrowToTypes = (args: {
  segments: readonly VisibleSegment[]
  onlyTypes: readonly RecordEventType[]
}): VisibleSegment[] =>
  args.segments.flatMap((segment) => {
    const kept =
      segment.onlyTypes === undefined
        ? [...args.onlyTypes]
        : segment.onlyTypes.filter((type) => args.onlyTypes.includes(type))
    return kept.length === 0 ? [] : [{ ...segment, onlyTypes: kept }]
  })

const segmentsOf = (params: {
  row: ThreadRow
  fromSeq: number
  throughSeq: number
  visible: EventReading
  hiddenTypes: readonly RecordEventType[] | undefined
}): VisibleSegment[] => {
  const { row, fromSeq, throughSeq } = params
  if (fromSeq > throughSeq) return []
  if (params.visible === false) return [{ fromSeq, throughSeq }]
  const state = decodeVisibility(row.visibility)
  const visible =
    params.visible === 'transcript'
      ? transcriptSegments({ state, fromSeq, throughSeq })
      : visibleSegments({ state, fromSeq, throughSeq })
  if (params.hiddenTypes === undefined) return visible
  return withHiddenTypes({ visible, fromSeq, throughSeq, types: params.hiddenTypes })
}

const readSegmentRows = async (params: {
  tx: ControlTx
  threadId: string
  segments: readonly VisibleSegment[]
  limit: number
  onlySeqs: readonly number[] | undefined
  excludeTypes: readonly RecordEventType[] | undefined
  maxBytes: number | undefined
}): Promise<BoundedEventRows> => {
  const { tx, segments, maxBytes, ...read } = params
  if (segments.length === 0) return { rows: [], stoppedEarly: false }
  if (maxBytes !== undefined && Number.isFinite(maxBytes) && tx.readEventsByBytes !== undefined) {
    return tx.readEventsByBytes({ ...read, segments, maxBytes })
  }
  const rows: StoredEvent[] = []
  for (const segment of segments) {
    if (rows.length >= params.limit) break
    const batch = await tx.readEvents({
      ...read,
      afterSeq: segment.fromSeq - 1,
      throughSeq: segment.throughSeq,
      limit: params.limit - rows.length,
      onlyTypes: segment.onlyTypes,
    })
    rows.push(...batch)
  }
  return { rows, stoppedEarly: false }
}

export const readEventsIn = async (params: {
  tx: ControlTx
  row: ThreadRow
  afterSeq: number
  limit: number
  visible: EventReading
  hiddenTypes?: readonly RecordEventType[] | undefined
  onlyTypes?: readonly RecordEventType[] | undefined
  onlySeqs?: readonly number[] | undefined
  maxBytes?: number | undefined
  throughSeq?: number | undefined
  eventSchema?: z.ZodType<RecordEvent> | undefined
  excludeTypes?: readonly RecordEventType[] | undefined
  timings?: ReadEventsTimings | undefined
  deferDecode?: boolean | undefined
}): Promise<ReadEventsPage> => {
  const { tx, row } = params
  const throughSeq = Math.min(row.headSeq, params.throughSeq ?? row.headSeq)
  const whole = segmentsOf({
    row,
    fromSeq: params.afterSeq + 1,
    throughSeq,
    visible: params.visible,
    hiddenTypes: params.hiddenTypes,
  })
  const segments =
    params.onlyTypes === undefined
      ? whole
      : narrowToTypes({ segments: whole, onlyTypes: params.onlyTypes })
  const { rows, stoppedEarly } = await readSegmentRows({
    tx,
    threadId: row.threadId,
    segments,
    limit: params.limit,
    onlySeqs: params.onlySeqs,
    excludeTypes: params.excludeTypes,
    maxBytes: params.maxBytes,
  })
  const boundaries =
    params.maxBytes === undefined
      ? { kept: rows, stoppedEarly: false }
      : boundRowsByBytes(rows, params.maxBytes)
  boundaries.stoppedEarly ||= stoppedEarly
  const extendedRows =
    params.onlyTypes === undefined && params.onlySeqs === undefined
      ? await extendPastCommit({ tx, row, throughSeq, rows: boundaries.kept })
      : boundaries.kept
  const lastRow = extendedRows[extendedRows.length - 1]
  const decode = (): RecordEvent[] => {
    const decodeStartedAt = performance.now()
    const events = extendedRows.map((stored) => decodeStoredEvent(stored, params.eventSchema))
    if (params.timings !== undefined) params.timings.decodeMs += performance.now() - decodeStartedAt
    return events
  }
  const more =
    lastRow !== undefined &&
    (boundaries.stoppedEarly || extendedRows.length >= params.limit) &&
    (lastRow.seq < throughSeq || (params.throughSeq === undefined && boundaries.stoppedEarly))
  const tail = more ? { next: lastRow.seq } : {}
  if (params.deferDecode === true) {
    return { events: [], ...tail, lastHash: lastRow?.hash, decodeLater: decode }
  }
  return { events: decode(), ...tail, lastHash: lastRow?.hash }
}
