export class SdkOutputError extends Error {
  readonly text: string
  readonly issues: readonly string[]

  constructor({ text, issues }: { text: string; issues: readonly string[] }) {
    super(`the final reply does not match the declared output shape: ${issues.join('; ')}`)
    this.name = 'SdkOutputError'
    this.text = text
    this.issues = issues
  }
}

export class SdkCostUnknownError extends Error {
  readonly spentUsd: number

  constructor({ spentUsd }: { spentUsd: number }) {
    super(
      `maxCostUsd cannot be enforced: a step reported no priced usage, so the turn's spend is unknown beyond the $${spentUsd.toFixed(6)} already priced. Declare a price for the model or drop maxCostUsd.`,
    )
    this.name = 'SdkCostUnknownError'
    this.spentUsd = spentUsd
  }
}
