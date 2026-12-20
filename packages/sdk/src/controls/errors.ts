import type { TurnCost } from '../spend-ledger'

export class SdkOutputError extends Error {
  readonly issues: readonly string[]
  spend: TurnCost | undefined = undefined

  constructor({ issues }: { issues: readonly string[] }) {
    super(`the turn ended without a valid result: ${issues.join('; ')}`)
    this.name = 'SdkOutputError'
    this.issues = issues
  }
}

export class SdkCostUnknownError extends Error {
  readonly spentUsd: number
  spend: TurnCost | undefined = undefined

  constructor({ spentUsd }: { spentUsd: number }) {
    super(
      `maxCostUsd cannot be enforced: a step reported no priced usage, so the turn's spend is unknown beyond the $${spentUsd.toFixed(6)} already priced. Declare a price for the model or drop maxCostUsd.`,
    )
    this.name = 'SdkCostUnknownError'
    this.spentUsd = spentUsd
  }
}
