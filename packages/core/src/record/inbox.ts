import { z } from 'zod'

import type { ThreadId } from '../events/ids'

export const INBOX_KIND_STOP = 'stop'
export const INBOX_KIND_RETRY = 'retry'
export const INBOX_KIND_RECORD = 'record'
export const INBOX_KIND_WAKE_RETRY = 'wake-retry'

export type InboxEntry = {
  sessionId: string
  inboxId: number
  kind: string
  payload: string
  postedAt: string
  consumedSeq: number | null
  threadId: ThreadId | null
  senderSessionId: string | null
}

export type InboxRefusal = { kind: 'already-consumed' } | { kind: 'unknown-inbox-entry' }

export type ConsumeResult = { ok: true; entry: InboxEntry } | { ok: false; refusal: InboxRefusal }

export function consume(params: { entry: InboxEntry | undefined; seq: number }): ConsumeResult {
  if (params.entry === undefined) return { ok: false, refusal: { kind: 'unknown-inbox-entry' } }
  if (params.entry.consumedSeq !== null) return { ok: false, refusal: { kind: 'already-consumed' } }
  return { ok: true, entry: { ...params.entry, consumedSeq: params.seq } }
}

export enum EStopCause {
  Operator = 'operator',
  Archive = 'archive',
}

export const stopPayloadSchema = z.object({
  cause: z.enum(EStopCause).optional(),
})

export const ARCHIVE_STOP_PAYLOAD = `{"cause":"${EStopCause.Archive}"}`

export const isArchiveStopPayload = (entry: InboxEntry): boolean =>
  entry.consumedSeq === null &&
  entry.threadId === null &&
  entry.kind === INBOX_KIND_STOP &&
  entry.payload === ARCHIVE_STOP_PAYLOAD

const parsedPayload = (payload: string): unknown => {
  try {
    return JSON.parse(payload)
  } catch {
    return undefined
  }
}

export const stopCauseOf = (entry: InboxEntry): EStopCause => {
  if (entry.kind !== INBOX_KIND_STOP) return EStopCause.Operator
  const parsed = stopPayloadSchema.safeParse(parsedPayload(entry.payload))
  if (!parsed.success) return EStopCause.Operator
  return parsed.data.cause ?? EStopCause.Operator
}

export const isArchiveStop = (entry: InboxEntry): boolean =>
  entry.consumedSeq === null && stopCauseOf(entry) === EStopCause.Archive

export const hasUnconsumedArchiveStop = (entries: readonly InboxEntry[]): boolean =>
  entries.some(isArchiveStop)
