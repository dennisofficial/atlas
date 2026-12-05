import type { Event, RecordEvent } from '@dltech/atlas-core'

import { INBOX_KIND_OPERATOR_ANSWER } from '../core/request'

export const OPERATOR_ANSWER_POST_TIMEOUT_MS = 20_000

export type AnswerReceipt = { inboxId: number; postedAt: string }

export const answerReceiptOf = (args: {
  events: readonly (Event | RecordEvent)[]
  callId: string
}): AnswerReceipt | null => {
  let receipt: AnswerReceipt | null = null
  for (const event of args.events) {
    if (event.type === 'tool-parked' && event.callId === args.callId) {
      receipt = null
      continue
    }
    if (event.type !== 'input-posted') continue
    if (event.kind !== INBOX_KIND_OPERATOR_ANSWER || event.callId !== args.callId) continue
    receipt ??= { inboxId: event.inboxId, postedAt: event.postedAt }
  }
  return receipt
}

export const answerWaitTextOf = (args: { sandboxWaking: boolean }): string =>
  args.sandboxWaking
    ? 'Answer received. Waiting for the sandbox to wake.'
    : 'Answer received. Delivering it to the session.'
