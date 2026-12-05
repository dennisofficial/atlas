import { answerReceiptScanOf, isAnswerReceipt, type RecordEvent } from '@dltech/atlas-core'
import type { z } from 'zod'

import type { ControlTx } from './port'
import { decodeStoredEvent } from './stored-event'

const RECEIPT_PAGE = 500

export const answerReceiptsIn = async (args: {
  tx: ControlTx
  threadId: string
  throughSeq: number
  candidates: readonly RecordEvent[]
  eventSchema?: z.ZodType<RecordEvent> | undefined
}): Promise<RecordEvent[]> => {
  const scan = answerReceiptScanOf(args.candidates)
  if (scan === undefined) return []
  const receipts: RecordEvent[] = []
  let afterSeq = scan.afterSeq
  for (;;) {
    const rows = await args.tx.readEvents({
      threadId: args.threadId,
      afterSeq,
      throughSeq: args.throughSeq,
      limit: RECEIPT_PAGE,
      onlyTypes: ['input-posted'],
    })
    for (const row of rows) {
      const event = decodeStoredEvent(row, args.eventSchema)
      if (isAnswerReceipt(event) && scan.callIds.has(event.callId)) receipts.push(event)
    }
    const last = rows[rows.length - 1]
    if (last === undefined || rows.length < RECEIPT_PAGE) return receipts
    afterSeq = last.seq
  }
}
