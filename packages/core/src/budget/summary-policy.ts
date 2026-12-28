export const SUMMARY_WINDOW_PERCENT = 70

export const SUMMARY_RETRY_GROWTH_TOKENS = 50_000

export type SummarySettings = { enabled: boolean; atTokens: number }

export function summaryThresholdOf(args: {
  settings: SummarySettings
  window: number | null
}): number | undefined {
  if (!args.settings.enabled || args.settings.atTokens <= 0) return undefined
  if (args.window === null || args.window <= 0) return args.settings.atTokens
  return Math.min(args.settings.atTokens, Math.floor((args.window * SUMMARY_WINDOW_PERCENT) / 100))
}

export function summaryDueOf(args: {
  used: number | null
  window: number | null
  settings: SummarySettings
  failedAtTokens?: number | undefined
}): boolean {
  const threshold = summaryThresholdOf({ settings: args.settings, window: args.window })
  if (threshold === undefined || args.used === null) return false
  if (args.used < threshold) return false
  if (args.failedAtTokens === undefined) return true
  return args.used >= args.failedAtTokens + SUMMARY_RETRY_GROWTH_TOKENS
}

export function nearlyFullOf(args: { used: number | null; window: number | null }): boolean {
  if (args.used === null || args.window === null || args.window <= 0) return false
  return args.used >= Math.floor((args.window * 9) / 10)
}
