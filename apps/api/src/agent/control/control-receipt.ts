import type { EffectReceiptKey } from '@dltech/atlas-db'

export const receiptOf = (call: {
  threadId: string
  stepKey?: string | undefined
}): EffectReceiptKey | undefined =>
  call.stepKey === undefined ? undefined : { threadId: call.threadId, stepKey: call.stepKey }
