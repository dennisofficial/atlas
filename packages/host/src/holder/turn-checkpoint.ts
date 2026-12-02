import { CHECKPOINTS_KEPT_PER_THREAD, checkpointRefOf, type ThreadId } from '@dltech/atlas-core'
import { logFieldsOf, type LogPort } from '@dltech/atlas-observability'
import { ECallStatus } from '@dltech/atlas-protocol'

import type { RemoteCalls } from '../calls/remote-calls'
import { checkpointCallOf } from './checkpoint-calls'
import type { HeldSessionDeps } from './held-session-deps'
import type { TurnLog } from './held-turns'
import type { PrepareResult, HostTimers, SessionRuntime } from './ports'
import { currentDirectoryOf } from './record/record-directory'

const PREPARED: PrepareResult = { ok: true }

export const CHECKPOINT_HOLD_MS = 30_000

const heldUntil = (args: {
  work: Promise<void>
  signal: AbortSignal
  timers: HostTimers
}): Promise<void> =>
  new Promise((resolve) => {
    const release = (): void => {
      args.timers.clearTimeout(timer)
      args.signal.removeEventListener('abort', release)
      resolve()
    }
    const timer = args.timers.setTimeout(release, CHECKPOINT_HOLD_MS)
    if (args.signal.aborted) release()
    args.signal.addEventListener('abort', release, { once: true })
    void args.work.then(release)
  })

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
  signal?: AbortSignal | undefined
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
      signal: args.signal,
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
  signal: AbortSignal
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
    signal: args.signal,
    ...(args.deps.log === undefined ? {} : { log: args.deps.log }),
  })
  runtime.workspaceGate?.hold(
    heldUntil({ work: snapshot, signal: args.signal, timers: args.deps.timers }),
  )
}
