import type { ClientSlot } from '@dltech/atlas-plugin-sdk'

import { operatorRequestEntries } from './request-entry'

export {
  OPERATOR_ANSWER_POST_TIMEOUT_MS,
  answerReceiptOf,
  answerWaitTextOf,
  type AnswerReceipt,
} from './answer-progress'
export { pendingOperatorRequestOf } from './pending-request'
export { answerLengthErrorOf, answerRefusalOf, settledRequestTitleOf } from './request-copy'
export { operatorRequestEntries, requestEntriesAt } from './request-entry'

export const operatorClient: ClientSlot = {
  hooks: [],
  entryFolds: [operatorRequestEntries],
}
