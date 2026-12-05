import type { RecordEvent } from './event'
import { EInputKind } from './input-events'

type InputPostedEvent = Extract<RecordEvent, { type: 'input-posted' }>

export type AnswerReceiptEvent = InputPostedEvent & { callId: string }

export const isAnswerReceipt = (event: RecordEvent): event is AnswerReceiptEvent =>
  event.type === 'input-posted' &&
  event.kind === EInputKind.OperatorAnswer &&
  event.callId !== undefined

export type AnswerReceiptScan = { afterSeq: number; callIds: ReadonlySet<string> }

export const answerReceiptScanOf = (
  events: readonly RecordEvent[],
): AnswerReceiptScan | undefined => {
  const parkedAt = new Map<string, number>()
  for (const event of events) {
    if (event.type === 'tool-parked') parkedAt.set(event.callId, event.seq)
    if (event.type === 'tool-result' || event.type === 'tool-denied') parkedAt.delete(event.callId)
  }
  if (parkedAt.size === 0) return undefined
  return { afterSeq: Math.min(...parkedAt.values()), callIds: new Set(parkedAt.keys()) }
}
