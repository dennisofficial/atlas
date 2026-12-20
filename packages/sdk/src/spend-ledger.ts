import type { ModelCost, RunId, ThreadId } from '@dltech/atlas-core'

import { TurnLedgerPort, type ThreadTreeSpend, type TurnSpend } from '@dltech/atlas-agent'

export class SpendLedger extends TurnLedgerPort {
  private readonly byRun = new Map<RunId, TurnSpend>()
  private readonly rows: TurnSpend[] = []

  record(spend: TurnSpend): Promise<void> {
    if (!this.byRun.has(spend.runId)) this.rows.push(spend)
    this.byRun.set(spend.runId, spend)
    return Promise.resolve()
  }

  /** A row count a turn can hold, so its spend reads every run recorded after it. */
  mark(): number {
    return this.rows.length
  }

  costSince(args: {
    threadId: ThreadId
    mark: number
    cost: ModelCost | undefined
  }): TurnCost | undefined {
    const rows = this.rows.slice(args.mark).filter((row) => row.threadId === args.threadId)
    if (rows.length === 0) return undefined
    return turnCostOf({ spend: mergedSpend(rows), cost: args.cost })
  }

  forThread(args: { threadId: ThreadId }): Promise<TurnSpend[]> {
    const rows = [...this.byRun.values()].filter((row) => row.threadId === args.threadId)
    return Promise.resolve(rows)
  }

  forThreadTree(args: { threadId: ThreadId }): Promise<ThreadTreeSpend> {
    return this.forThread(args).then((own) => ({ own, delegated: [] }))
  }

  lastForRun(runId: RunId): TurnSpend | undefined {
    return this.byRun.get(runId)
  }
}

/**
 * A run's cost. Tokens are absent when no step reported usage, and dollars are absent when the model
 * declares no price, so both unknowns read the same way: the field is left out, never set to zero.
 */
export type TurnCost = {
  steps: number
  durationMs: number
  inputTokens?: number | undefined
  outputTokens?: number | undefined
  cacheReadTokens?: number | undefined
  costUsd?: number | undefined
  source?: ESpendSource | undefined
}

export enum ESpendSource {
  Gateway = 'gateway',
  Catalogue = 'catalogue',
}

const PER_MILLION = 1_000_000

type SpendNumber =
  | 'steps'
  | 'inputTokens'
  | 'outputTokens'
  | 'cacheReadTokens'
  | 'cacheWriteTokens'
  | 'durationMs'
  | 'billedUsd'

const sumOf = (rows: readonly TurnSpend[], field: SpendNumber): number =>
  rows.reduce((total, row) => total + (row[field] ?? 0), 0)

const mergedSpend = (rows: readonly TurnSpend[]): TurnSpend => {
  const first = rows[0] as TurnSpend
  const billed = rows.every((row) => row.billedUsd !== undefined)
  return {
    runId: first.runId,
    threadId: first.threadId,
    status: first.status,
    providerId: first.providerId,
    modelId: first.modelId,
    steps: sumOf(rows, 'steps'),
    inputTokens: sumOf(rows, 'inputTokens'),
    outputTokens: sumOf(rows, 'outputTokens'),
    cacheReadTokens: sumOf(rows, 'cacheReadTokens'),
    cacheWriteTokens: sumOf(rows, 'cacheWriteTokens'),
    startedAt: first.startedAt,
    endedAt: (rows.at(-1) as TurnSpend).endedAt,
    durationMs: sumOf(rows, 'durationMs'),
    ...(billed ? { billedUsd: sumOf(rows, 'billedUsd') } : {}),
  }
}

const dollarsOf = ({ spend, cost }: { spend: TurnSpend; cost: ModelCost }): number => {
  const input = (spend.inputTokens / PER_MILLION) * cost.inputPerMillion
  const output = (spend.outputTokens / PER_MILLION) * cost.outputPerMillion
  const cacheRead = (spend.cacheReadTokens / PER_MILLION) * (cost.cacheReadPerMillion ?? 0)
  const cacheWrite = (spend.cacheWriteTokens / PER_MILLION) * (cost.cacheWritePerMillion ?? 0)
  return input + output + cacheRead + cacheWrite
}

/** Read a ledger row as a cost, keeping tokens and dollars out when they are unknown. */
export const turnCostOf = ({
  spend,
  cost,
}: {
  spend: TurnSpend | undefined
  cost: ModelCost | undefined
}): TurnCost => {
  if (spend === undefined) return { steps: 0, durationMs: 0 }
  const usageKnown = spend.inputTokens > 0 || spend.outputTokens > 0
  const costUsd =
    spend.billedUsd ?? (usageKnown && cost !== undefined ? dollarsOf({ spend, cost }) : undefined)
  if (!usageKnown && costUsd === undefined)
    return { steps: spend.steps, durationMs: spend.durationMs }
  return {
    steps: spend.steps,
    durationMs: spend.durationMs,
    ...(usageKnown
      ? {
          inputTokens: spend.inputTokens,
          outputTokens: spend.outputTokens,
          cacheReadTokens: spend.cacheReadTokens,
        }
      : {}),
    ...(costUsd === undefined
      ? {}
      : {
          costUsd,
          source: spend.billedUsd === undefined ? ESpendSource.Catalogue : ESpendSource.Gateway,
        }),
  }
}
