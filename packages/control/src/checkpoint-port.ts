import type { LogHead } from '@dltech/atlas-core'

export type CheckpointRow = {
  threadId: string
  atSeq: number
  headHash: string
  foldVersion: string
  digest: string
  state: string
  stateBytes: number
  eventsFolded: number
  pendingInputs: number
  owesEnding: boolean
  epoch: number
  createdAt: string
}

export type CheckpointHeader = Omit<CheckpointRow, 'state'>

export type CheckpointKey = Pick<CheckpointRow, 'threadId' | 'foldVersion' | 'atSeq'>

export type CheckpointWrite = Omit<CheckpointRow, 'createdAt'>

export type CheckpointRead = {
  head: LogHead
  visibility: string
  rows: CheckpointHeader[]
  newest?: CheckpointRow | undefined
}

export type ReadCheckpointsParams = { threadId: string; foldVersion: string; limit: number }

export type CheckpointMeta = Pick<
  CheckpointRow,
  'atSeq' | 'headHash' | 'pendingInputs' | 'owesEnding'
>

export type InputsMeta = Pick<CheckpointMeta, 'atSeq' | 'headHash' | 'pendingInputs'>

export type ThreadSummaryRow = {
  threadId: string
  headSeq: number
  headHash: string
  checkpoint?: CheckpointMeta | undefined
  inputs?: InputsMeta | undefined
}

export interface CheckpointTx {
  readCheckpointRow(key: CheckpointKey): Promise<CheckpointRow | undefined>
  upsertCheckpoint(row: CheckpointWrite): Promise<boolean>
  pruneCheckpoints(params: {
    threadId: string
    foldVersion: string
    keepNewest: number
    deepBefore: number
  }): Promise<void>
  sweepStaleCheckpoints(params: { foldVersion: string; limit: number }): Promise<void>
  readThreadSummaries(params: {
    threadIds: readonly string[]
    foldVersion: string
  }): Promise<ThreadSummaryRow[]>
}
