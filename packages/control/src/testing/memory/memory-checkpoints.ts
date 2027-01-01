import { PENDING_INPUTS_FOLD } from '@dltech/atlas-core'

import { checkpointsToDelete, STALE_CHECKPOINT_AGE_MS } from '../../checkpoint-ops'
import type {
  CheckpointKey,
  CheckpointRead,
  CheckpointRow,
  CheckpointWrite,
  ReadCheckpointsParams,
  ThreadSummaryRow,
} from '../../port'
import type { State } from './memory-state'
import { readThreadIn } from './memory-threads'

const rowsOf = (params: { state: State; threadId: string }): CheckpointRow[] =>
  params.state.checkpoints.get(params.threadId) ?? []

export const readCheckpointRowsIn = (params: {
  state: State
  threadId: string
  foldVersion: string
  limit: number
}): CheckpointRow[] =>
  rowsOf(params)
    .filter((row) => row.foldVersion === params.foldVersion)
    .sort((left, right) => right.atSeq - left.atSeq)
    .slice(0, params.limit)
    .map((row) => ({ ...row }))

export const readCheckpointsIn = (
  params: ReadCheckpointsParams & { state: State },
): CheckpointRead | undefined => {
  const thread = readThreadIn(params)
  if (thread === undefined) return undefined
  const events = params.state.events.get(params.threadId) ?? []
  const usable = readCheckpointRowsIn(params).filter((row) =>
    events.some((event) => event.seq === row.atSeq && event.hash === row.headHash),
  )
  const [newest] = usable
  return {
    head: { seq: thread.headSeq, hash: thread.headHash },
    visibility: thread.visibility,
    rows: usable.map(({ state: _state, ...header }) => header),
    ...(newest === undefined ? {} : { newest }),
  }
}

export const readCheckpointRowIn = (params: {
  state: State
  key: CheckpointKey
}): CheckpointRow | undefined => {
  const { key } = params
  const row = rowsOf({ state: params.state, threadId: key.threadId }).find(
    (candidate) => candidate.foldVersion === key.foldVersion && candidate.atSeq === key.atSeq,
  )
  return row === undefined ? undefined : { ...row }
}

export const upsertCheckpointIn = (params: {
  state: State
  row: CheckpointWrite
  now: string
}): boolean => {
  const { state, row } = params
  const rows = rowsOf({ state, threadId: row.threadId })
  const newer = rows.some(
    (existing) => existing.foldVersion === row.foldVersion && existing.atSeq > row.atSeq,
  )
  if (newer) return false
  const kept = rows.filter(
    (existing) => existing.atSeq !== row.atSeq || existing.foldVersion !== row.foldVersion,
  )
  state.checkpoints.set(row.threadId, [...kept, { ...row, createdAt: params.now }])
  return true
}

export const pruneCheckpointsIn = (params: {
  state: State
  threadId: string
  foldVersion: string
  keepNewest: number
  deepBefore: number
}): void => {
  const rows = rowsOf(params)
  const doomed = checkpointsToDelete({ ...params, rows })
  params.state.checkpoints.set(
    params.threadId,
    rows.filter(
      (row) =>
        !doomed.some((gone) => gone.atSeq === row.atSeq && gone.foldVersion === row.foldVersion),
    ),
  )
}

const checkpointKey = (row: { threadId: string; foldVersion: string; atSeq: number }): string =>
  `${row.threadId} ${row.foldVersion} ${row.atSeq}`

export const sweepStaleCheckpointsIn = (params: {
  state: State
  foldVersion: string
  limit: number
  now: string
}): void => {
  const cutoff = Date.parse(params.now) - STALE_CHECKPOINT_AGE_MS
  const kept = [params.foldVersion, PENDING_INPUTS_FOLD]
  const stale = [...params.state.checkpoints.values()].flatMap((rows) =>
    rows.filter((row) => !kept.includes(row.foldVersion) && Date.parse(row.createdAt) < cutoff),
  )
  stale.sort((left, right) => Date.parse(left.createdAt) - Date.parse(right.createdAt))
  const doomed = new Set(stale.slice(0, params.limit).map(checkpointKey))
  for (const [threadId, rows] of params.state.checkpoints) {
    const left = rows.filter((row) => !doomed.has(checkpointKey(row)))
    if (left.length !== rows.length) params.state.checkpoints.set(threadId, left)
  }
}

export const readThreadSummariesIn = (params: {
  state: State
  threadIds: readonly string[]
  foldVersion: string
}): ThreadSummaryRow[] =>
  params.threadIds.flatMap((threadId) => {
    const thread = params.state.threads.get(threadId)
    if (thread === undefined) return []
    const newestOf = (foldVersion: string): CheckpointRow | undefined =>
      readCheckpointRowsIn({ state: params.state, threadId, foldVersion, limit: 1 })[0]
    const newest = newestOf(params.foldVersion)
    const inputs = newestOf(PENDING_INPUTS_FOLD)
    return [
      {
        threadId,
        headSeq: thread.headSeq,
        headHash: thread.headHash,
        ...(newest === undefined
          ? {}
          : {
              checkpoint: {
                atSeq: newest.atSeq,
                headHash: newest.headHash,
                pendingInputs: newest.pendingInputs,
                owesEnding: newest.owesEnding,
              },
            }),
        ...(inputs === undefined
          ? {}
          : {
              inputs: {
                atSeq: inputs.atSeq,
                headHash: inputs.headHash,
                pendingInputs: inputs.pendingInputs,
              },
            }),
      },
    ]
  })

export const queuedThreadIdsIn = (params: { state: State; sessionId: string }): string[] => {
  const entries = params.state.inbox.get(params.sessionId) ?? []
  const ids = entries.flatMap((entry) =>
    entry.consumedSeq === null && entry.threadId !== null ? [entry.threadId as string] : [],
  )
  return [...new Set(ids)].sort()
}
