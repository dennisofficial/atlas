import { SdkModelTimeoutError } from './activity'
import { SdkCostUnknownError, SdkOutputError } from './controls/errors'
import type { TurnCost } from './spend-ledger'

export type SdkTurnError = SdkOutputError | SdkCostUnknownError | SdkModelTimeoutError

const isTurnError = (error: unknown): error is SdkTurnError =>
  error instanceof SdkOutputError ||
  error instanceof SdkCostUnknownError ||
  error instanceof SdkModelTimeoutError

/** Put the turn's spend on an SDK turn error, so a caller that only sees the throw still knows the cost. */
export const withSpend = ({
  error,
  spend,
}: {
  error: unknown
  spend: TurnCost | undefined
}): unknown => {
  if (spend !== undefined && isTurnError(error)) error.spend = spend
  return error
}
