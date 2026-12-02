import { CHECKPOINTS_KEPT_PER_THREAD, checkpointRefOf, type ThreadId } from '@dltech/atlas-core'
import { logFieldsOf, type LogPort } from '@dltech/atlas-observability'
import { ECallStatus } from '@dltech/atlas-protocol'

import type { RemoteCalls } from '../calls/remote-calls'
import { checkpointCallOf } from './checkpoint-calls'
import type { HeldSessionDeps } from './held-session-deps'
import type { TurnLog } from './held-turns'
import type { PrepareResult, SessionRuntime } from './ports'
import { currentDirectoryOf } from './record/record-directory'

const PREPARED: PrepareResult = { ok: true }

const turnStartedSeqOf = (args: { record: Pick<TurnLog, 'eventCache'>; turnId: string }) =>
  args.record
    .eventCache()
    .windowEvents()
    .findLast((event) => event.type === 'turn-started' && event.turnId === args.turnId)?.seq

export const takeTurnCheckpoint = async (args: {
  threadId: ThreadId
  turnId: string
  turnStarted: Promise<void>
  record: Pick<TurnLog, 'eventCache'>
  directory(): string | undefined
  prepared(): Promise<PrepareResult>
  remoteCalls: Pick<RemoteCalls, 'invoke' | 'ack'>
  log?: LogPort | undefined
}): Promise<void> => {
  try {
    const prepared = await args.prepared()
    if (!prepared.ok) return
    await args.turnStarted
    const seq = turnStartedSeqOf({ record: args.record, turnId: args.turnId })
    const repoPath = args.directory()
    if (seq === undefined || repoPath === undefined) return
    const ref = checkpointRefOf({ threadId: args.threadId, seq })
    const result = await checkpointCallOf({
      remoteCalls: args.remoteCalls,
      op: { op: 'git.checkpoint.create', repoPath, ref, keep: CHECKPOINTS_KEPT_PER_THREAD },
    })
    if (
      result?.status === ECallStatus.Ok &&
      result.op === 'git.checkpoint.create' &&
      result.value.state === 'created'
    ) {
      return
    }
    args.log?.warn({
      source: 'holder.checkpoint',
      message: `snapshotting ${repoPath} into ${ref} failed, so this turn has no code checkpoint`,
      ...(result?.status === ECallStatus.Failed ? { error: result.error.message } : {}),
    })
  } catch (error) {
    args.log?.warn({
      source: 'holder.checkpoint',
      message: `snapshotting the workspace of ${args.threadId} failed`,
      ...logFieldsOf({ error }),
    })
  }
}

export const beginTurnCheckpoint = (args: {
  deps: HeldSessionDeps
  started: { turnId: string; recorded: Promise<void>; newTurn: boolean }
  drive: {
    record: TurnLog
    threadId: ThreadId
    runtime?: SessionRuntime | undefined
  }
}): void => {
  const runtime = args.drive.runtime
  if (runtime === undefined || !args.started.newTurn) return
  const snapshot = takeTurnCheckpoint({
    threadId: args.drive.threadId,
    turnId: args.started.turnId,
    turnStarted: args.started.recorded,
    record: args.drive.record,
    directory: () =>
      currentDirectoryOf({
        state: args.drive.record.eventCache().loopState(),
        launchDirectory: runtime.launchDirectory,
      }),
    prepared: () => runtime.workspaceGate?.result ?? Promise.resolve(PREPARED),
    remoteCalls: runtime.remoteCalls,
    ...(args.deps.log === undefined ? {} : { log: args.deps.log }),
  })
  runtime.workspaceGate?.hold(snapshot)
}
