import type { SandboxCompute } from '@dltech/atlas-core'
import type { UsageSummary } from '@dltech/atlas-session-details'

export const ELAPSED_TICK_MS = 30_000
export const SANDBOX_TICK_MS = 5_000

export type UsageStatValue = { label: string; value: string }

export const startedAtOf = (args: {
  rows: readonly { sessionId: string; createdAt: string }[] | undefined
  sessionId: string
}): string | undefined => args.rows?.find((row) => row.sessionId === args.sessionId)?.createdAt

export const usageTickOf = (args: {
  compute: SandboxCompute | undefined
  startedAt: string | undefined
}): { enabled: boolean; tickMs: number } => {
  const sandboxRunning = args.compute !== undefined && args.compute.tick !== null
  if (sandboxRunning) return { enabled: true, tickMs: SANDBOX_TICK_MS }
  return { enabled: args.startedAt !== undefined, tickMs: ELAPSED_TICK_MS }
}

export const usageStatsOf = (summary: UsageSummary): readonly UsageStatValue[] => {
  const stats: UsageStatValue[] = []
  if (summary.spent !== null) stats.push({ label: 'Spent', value: summary.spent })
  if (summary.sandbox !== null) stats.push({ label: 'Sandbox', value: summary.sandbox })
  if (summary.elapsed !== null) stats.push({ label: 'Running', value: summary.elapsed })
  if (summary.tokens !== null) {
    stats.push({ label: 'In', value: summary.tokens.input })
    stats.push({ label: 'Out', value: summary.tokens.output })
  }
  if (summary.cached !== null) stats.push({ label: 'Cached', value: `${summary.cached.percent}%` })
  return stats
}
