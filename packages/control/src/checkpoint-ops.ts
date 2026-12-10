import { createHash } from 'node:crypto'

import { DEEP_ROW_DISTANCE, KEPT_CHECKPOINT_ROWS, type LogHead } from '@dltech/atlas-core'

import { UnknownThreadError } from './errors'
import type {
  CheckpointHeader,
  CheckpointWrite,
  ControlTx,
  ThreadRow,
  ThreadSummaryRow,
} from './port'

export const STALE_CHECKPOINT_AGE_MS = 60 * 60 * 1000

const STALE_CHECKPOINT_SWEEP_ROWS = 20

export enum ECheckpointRefusal {
  DigestMismatch = 'digest-mismatch',
  AheadOfHead = 'ahead-of-head',
  HashMismatch = 'hash-mismatch',
}

export type CheckpointWriteResult = { written: boolean; refusal?: ECheckpointRefusal | undefined }

export type CheckpointRead = { head: LogHead; visibility: string; rows: CheckpointHeader[] }

const encoder = new TextEncoder()

const headOf = (row: ThreadRow): LogHead => ({ seq: row.headSeq, hash: row.headHash })

const requireThread = async (params: { tx: ControlTx; threadId: string }): Promise<ThreadRow> => {
  const row = await params.tx.readThread(params.threadId)
  if (row === undefined) throw new UnknownThreadError(params.threadId)
  return row
}

export const readCheckpointsIn = async (params: {
  tx: ControlTx
  threadId: string
  foldVersion: string
}): Promise<CheckpointRead> => {
  const { tx, threadId } = params
  const thread = await requireThread({ tx, threadId })
  const candidates = await tx.readCheckpointHeaders({
    threadId,
    foldVersion: params.foldVersion,
    limit: KEPT_CHECKPOINT_ROWS,
  })
  const rows: CheckpointHeader[] = []
  for (const row of candidates) {
    const cursor = await tx.readEventCursor({ threadId, seq: row.atSeq })
    if (cursor !== undefined && cursor.hash === row.headHash) rows.push(row)
  }
  return { head: headOf(thread), visibility: thread.visibility, rows }
}

const refusalOf = async (params: {
  tx: ControlTx
  thread: ThreadRow
  row: CheckpointWrite
}): Promise<ECheckpointRefusal | undefined> => {
  const { tx, thread, row } = params
  const bytes = encoder.encode(row.state)
  if (createHash('sha256').update(bytes).digest('hex') !== row.digest)
    return ECheckpointRefusal.DigestMismatch
  if (row.atSeq < 1 || row.atSeq > thread.headSeq) return ECheckpointRefusal.AheadOfHead
  const cursor = await tx.readEventCursor({ threadId: row.threadId, seq: row.atSeq })
  if (cursor === undefined || cursor.hash !== row.headHash) return ECheckpointRefusal.HashMismatch
  return undefined
}

export const writeCheckpointIn = async (params: {
  tx: ControlTx
  row: CheckpointWrite
}): Promise<CheckpointWriteResult> => {
  const { tx, row } = params
  const thread = await requireThread({ tx, threadId: row.threadId })
  const refusal = await refusalOf({ tx, thread, row })
  if (refusal !== undefined) return { written: false, refusal }
  if (!(await tx.upsertCheckpoint(row))) return { written: false }
  await tx.pruneCheckpoints({
    threadId: row.threadId,
    foldVersion: row.foldVersion,
    keepNewest: KEPT_CHECKPOINT_ROWS,
    deepBefore: row.atSeq - DEEP_ROW_DISTANCE,
  })
  await tx.sweepStaleCheckpoints({
    foldVersion: row.foldVersion,
    limit: STALE_CHECKPOINT_SWEEP_ROWS,
  })
  return { written: true }
}

export const checkpointsToDelete = (params: {
  rows: readonly { atSeq: number; foldVersion: string }[]
  foldVersion: string
  keepNewest: number
  deepBefore: number
}): { atSeq: number; foldVersion: string }[] => {
  const own = params.rows
    .filter((row) => row.foldVersion === params.foldVersion)
    .sort((left, right) => right.atSeq - left.atSeq)
  const kept = new Set(own.slice(0, params.keepNewest).map((row) => row.atSeq))
  const deep = own.find((row) => row.atSeq <= params.deepBefore)
  if (deep !== undefined) kept.add(deep.atSeq)
  return params.rows.filter((row) =>
    row.foldVersion === params.foldVersion ? !kept.has(row.atSeq) : true,
  )
}

export const readThreadSummariesIn = (params: {
  tx: ControlTx
  threadIds: readonly string[]
  foldVersion: string
}): Promise<ThreadSummaryRow[]> =>
  params.threadIds.length === 0
    ? Promise.resolve([])
    : params.tx.readThreadSummaries({
        threadIds: params.threadIds,
        foldVersion: params.foldVersion,
      })
