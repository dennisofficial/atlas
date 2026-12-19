import {
  addUsage,
  NOTHING_BILLED,
  type BilledUsage,
  type ThreadId,
  type ModelUsage,
  type ProviderIdentity,
  type RunId,
} from '@dltech/atlas-core'

import type { TurnLedgerDeps, TurnSpendTally } from './turn-spend'

export type { TurnLedgerDeps, TurnSpendTally }

export const TURN_CRASHED = 'crashed'

export type RecordTurnSpendArgs = TurnLedgerDeps & {
  threadId: ThreadId
  runId: RunId
  status: string
  failureKind?: string
  model: ProviderIdentity
  steps: number
  usage: BilledUsage
  billedUsd?: number
  startedAt: string
  endedAt: string
}

const elapsedMs = ({ startedAt, endedAt }: { startedAt: string; endedAt: string }): number => {
  const span = Date.parse(endedAt) - Date.parse(startedAt)
  return Number.isFinite(span) && span > 0 ? span : 0
}

export async function recordTurnSpend(args: RecordTurnSpendArgs): Promise<void> {
  const { ledger, startedAt, endedAt } = args
  if (ledger === undefined) return
  if (args.steps === 0 && args.status !== TURN_CRASHED) return

  const spend = {
    runId: args.runId,
    threadId: args.threadId,
    status: args.status,
    providerId: args.model.id,
    modelId: args.model.modelId,
    steps: args.steps,
    ...args.usage,
    ...(args.billedUsd === undefined ? {} : { billedUsd: args.billedUsd }),
    startedAt,
    endedAt,
    durationMs: elapsedMs({ startedAt, endedAt }),
  }

  try {
    await ledger.record(spend)
  } catch (error) {
    args.onLedgerFailure?.(error)
  }

  args.telemetry?.turnCompleted({
    status: spend.status,
    ...(args.failureKind === undefined ? {} : { failureKind: args.failureKind }),
    providerId: spend.providerId,
    modelId: spend.modelId,
    steps: spend.steps,
    inputTokens: spend.inputTokens,
    outputTokens: spend.outputTokens,
    cacheReadTokens: spend.cacheReadTokens,
    cacheWriteTokens: spend.cacheWriteTokens,
    durationMs: spend.durationMs,
  })

  if (args.status === TURN_CRASHED) {
    args.telemetry?.exception({ kind: 'turn-crashed', messageClass: 'crashed' })
  }
}

export function openTurnSpend(args: TurnLedgerDeps & { model: ProviderIdentity }): TurnSpendTally {
  const nowOf = (): string => args.clock?.now() ?? new Date().toISOString()
  const startedAt = nowOf()
  let usage: BilledUsage = NOTHING_BILLED
  let steps = 0
  let billedUsd: number | undefined
  let usageSteps = 0
  let billedSteps = 0

  const countSpend = (reported: ModelUsage | undefined, billed: number | undefined): void => {
    if (reported === undefined) return
    usage = addUsage({ billed: usage, step: reported })
    usageSteps += 1
    if (billed === undefined) return
    billedUsd = (billedUsd ?? 0) + billed
    billedSteps += 1
  }

  return {
    countStep(reported, billed) {
      steps += 1
      countSpend(reported, billed)
    },

    countRelief(reported, billed) {
      countSpend(reported, billed)
    },

    settle: ({ threadId, runId, status, failureKind }) =>
      recordTurnSpend({
        ...args,
        threadId,
        runId,
        status,
        ...(failureKind === undefined ? {} : { failureKind }),
        steps,
        usage,
        ...(billedUsd === undefined || billedSteps !== usageSteps ? {} : { billedUsd }),
        startedAt,
        endedAt: nowOf(),
      }),
  }
}
