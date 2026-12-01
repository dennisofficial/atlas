import { formatTokens } from '@dltech/atlas-client/crew'
import type { SpendTally } from '@dltech/atlas-core'

export type TokenStats = { input: string; output: string; cached: string | null }

export function cacheHitRateOf(spend: SpendTally | null): number | null {
  if (spend === null) return null
  const input = spend.cacheReadTokens + spend.uncachedInputTokens
  if (input === 0) return null
  return Math.round((spend.cacheReadTokens / input) * 100)
}

export function tokenStatsOf(spend: SpendTally): TokenStats | null {
  if (spend.inputTokens === 0 && spend.outputTokens === 0) return null
  return {
    input: formatTokens(spend.uncachedInputTokens),
    output: formatTokens(spend.outputTokens),
    cached: spend.cacheReadTokens > 0 ? formatTokens(spend.cacheReadTokens) : null,
  }
}
