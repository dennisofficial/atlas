import { checkpointsToDelete } from '../../checkpoint-ops'
import type { CheckpointRow, CheckpointWrite, ThreadSummaryRow } from '../../port'
import type { State } from './memory-state'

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

export const readThreadSummariesIn = (params: {
  state: State
  threadIds: readonly string[]
  foldVersion: string
}): ThreadSummaryRow[] =>
  params.threadIds.flatMap((threadId) => {
    const thread = params.state.threads.get(threadId)
    if (thread === undefined) return []
    const [newest] = readCheckpointRowsIn({
      state: params.state,
      threadId,
      foldVersion: params.foldVersion,
      limit: 1,
    })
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
