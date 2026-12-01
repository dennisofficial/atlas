import type { SandboxCompute } from '@dltech/atlas-core'
import type { UsageSummary } from '@dltech/atlas-session-details'

export const ELAPSED_TICK_MS = 30_000
export const SANDBOX_TICK_MS = 5_000

export type TUsageStat = { value: string; unit: string }

export type TUsageLine = { start: readonly TUsageStat[]; end: TUsageStat | null }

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

export const usageLinesOf = (summary: UsageSummary): readonly TUsageLine[] => {
  const cost: TUsageLine = {
    start: [
      ...(summary.spent === null ? [] : [{ value: summary.spent, unit: 'spent' }]),
      ...(summary.sandbox === null ? [] : [{ value: summary.sandbox, unit: 'sandbox' }]),
    ],
    end: summary.elapsed === null ? null : { value: summary.elapsed, unit: 'running' },
  }
  const tokens: TUsageLine = {
    start:
      summary.tokens === null
        ? []
        : [
            { value: summary.tokens.input, unit: 'in' },
            { value: summary.tokens.output, unit: 'out' },
          ],
    end: summary.cached === null ? null : { value: `${summary.cached.percent}%`, unit: 'cached' },
  }
  return [cost, tokens].filter((line) => line.start.length > 0 || line.end !== null)
}
