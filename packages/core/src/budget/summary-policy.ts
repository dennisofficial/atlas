export const SUMMARY_WINDOW_PERCENT = 70

export const SUMMARY_RETRY_GROWTH_TOKENS = 50_000

export const SUMMARY_RETRY_GROWTH_PERCENT = 5

export type SummarySettings = { enabled: boolean; atTokens: number }

export function summaryThresholdOf(args: {
  settings: SummarySettings
  window: number | null
}): number | undefined {
  if (!args.settings.enabled || args.settings.atTokens <= 0) return undefined
  if (args.window === null || args.window <= 0) return args.settings.atTokens
  return Math.min(args.settings.atTokens, Math.floor((args.window * SUMMARY_WINDOW_PERCENT) / 100))
}

export function summaryGrowthGapOf(args: { window: number | null }): number {
  if (args.window === null || args.window <= 0) return SUMMARY_RETRY_GROWTH_TOKENS
  return Math.min(
    SUMMARY_RETRY_GROWTH_TOKENS,
    Math.floor((args.window * SUMMARY_RETRY_GROWTH_PERCENT) / 100),
  )
}

export function summaryDueOf(args: {
  used: number | null
  window: number | null
  settings: SummarySettings
  failedAtTokens?: number | undefined
  doneAtTokens?: number | undefined
}): boolean {
  const threshold = summaryThresholdOf({ settings: args.settings, window: args.window })
  if (threshold === undefined || args.used === null) return false
  if (args.used < threshold) return false
  const gap = summaryGrowthGapOf({ window: args.window })
  if (args.failedAtTokens !== undefined && args.used < args.failedAtTokens + gap) return false
  if (args.doneAtTokens === undefined) return true
  if (nearlyFullOf(args)) return true
  return args.used >= args.doneAtTokens + gap
}

export function nearlyFullOf(args: { used: number | null; window: number | null }): boolean {
  if (args.used === null || args.window === null || args.window <= 0) return false
  return args.used >= Math.floor((args.window * 9) / 10)
}

export type SummaryGates = {
  failedAtTokens?: number | undefined
  doneAtTokens?: number | undefined
}

export type SummaryDecision = { due: boolean; gates: SummaryGates }

export function summaryDecisionOf(args: {
  used: number | null
  window: number | null
  settings: SummarySettings
  failedAtTokens?: number | undefined
  doneAtTokens?: number | undefined
}): SummaryDecision {
  const threshold = summaryThresholdOf({ settings: args.settings, window: args.window })
  const belowThreshold = threshold !== undefined && args.used !== null && args.used < threshold
  const gates: SummaryGates = belowThreshold
    ? {}
    : { failedAtTokens: args.failedAtTokens, doneAtTokens: args.doneAtTokens }
  return { due: summaryDueOf({ ...args, ...gates }), gates }
}
