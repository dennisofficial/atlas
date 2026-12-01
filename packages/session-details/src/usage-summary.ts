import { formatTokens } from '@dltech/atlas-client/crew'
import { formatElapsed } from '@dltech/atlas-client/transcript'
import {
  formatUsd,
  sandboxComputeAt,
  type SandboxCompute,
  type SpendTally,
} from '@dltech/atlas-core'

import { cacheHitRateOf, tokenStatsOf } from './usage-model'

export type UsageSummary = {
  spent: string | null
  sandbox: string | null
  elapsed: string | null
  tokens: { input: string; output: string } | null
  cached: { percent: number; tokens: string } | null
  hasSpend: boolean
}

export const elapsedLabelOf = (args: {
  startedAt: string | undefined
  now: number
}): string | null => {
  if (args.startedAt === undefined) return null
  const started = Date.parse(args.startedAt)
  if (Number.isNaN(started)) return null
  return formatElapsed(Math.max(0, args.now - started))
}

export const sandboxCostLabelOf = (args: {
  compute: SandboxCompute | undefined
  now: number
}): string | null => {
  if (args.compute === undefined || args.compute.costUsd === null) return null
  const aged = sandboxComputeAt({ compute: args.compute, now: args.now })
  return aged.costUsd === null ? null : formatUsd(aged.costUsd)
}

export const usageSummaryOf = (args: {
  spend: SpendTally | null
  compute: SandboxCompute | undefined
  startedAt: string | undefined
  now: number
}): UsageSummary | null => {
  const { spend, compute, startedAt, now } = args
  const cost = spend?.costUsd ?? null
  const stats = spend === null ? null : tokenStatsOf(spend)
  const cacheHitRate = cacheHitRateOf(spend)
  const sandbox = sandboxCostLabelOf({ compute, now })
  const elapsed = elapsedLabelOf({ startedAt, now })
  const hasSpend = cost !== null || stats !== null || cacheHitRate !== null || sandbox !== null
  if (elapsed === null && !hasSpend) return null
  return {
    spent: cost === null ? null : formatUsd(cost),
    sandbox,
    elapsed,
    tokens: stats === null ? null : { input: stats.input, output: stats.output },
    cached:
      cacheHitRate === null || spend === null
        ? null
        : { percent: cacheHitRate, tokens: formatTokens(spend.cacheReadTokens) },
    hasSpend,
  }
}
