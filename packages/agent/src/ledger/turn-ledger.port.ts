import type { ThreadId, RunId } from '@dltech/atlas-core'

export type TurnSpend = {
  runId: RunId
  threadId: ThreadId
  status: string
  providerId: string
  modelId: string
  steps: number
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
  startedAt: string
  endedAt: string
  durationMs: number
  billedUsd?: number
}

export type ThreadTreeSpend = {
  own: readonly TurnSpend[]
  delegated: readonly TurnSpend[]
}

export abstract class TurnLedgerPort {
  abstract record(spend: TurnSpend): Promise<void>
  abstract forThread(args: { threadId: ThreadId }): Promise<TurnSpend[]>
  abstract forThreadTree(args: { threadId: ThreadId }): Promise<ThreadTreeSpend>
}
