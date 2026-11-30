import type { LoopTurnRunner, PauseSignal } from '@dltech/atlas-agent'
import type { ThreadId } from '@dltech/atlas-core'

import type { DrainInput } from './held-early-intake'
import { logDriveFault } from './held-runner'
import type { HeldSessionDeps } from './held-session-deps'
import type { HeldTurns } from './held-turns'
import type { SessionRuntime } from './ports'
import type { SessionRecord } from './record/record-adapter'

export const startHeldTurn = (args: {
  deps: HeldSessionDeps
  turns: HeldTurns
  record: SessionRecord
  pause: PauseSignal
  runner: LoopTurnRunner
  threadId: ThreadId
  resume: boolean
  runtime?: SessionRuntime | undefined
  queuedAt?: string | undefined
  inboxHead?: number | undefined
  drainInput?: DrainInput | undefined
  refreshBranches(): void
  onFault(): void
  onSettled(): void
}): void => {
  void args.turns
    .drive({
      runner: args.runner,
      record: args.record,
      threadId: args.threadId,
      pause: args.pause,
      resume: args.resume,
      ...(args.runtime === undefined ? {} : { runtime: args.runtime }),
      ...(args.queuedAt === undefined ? {} : { queuedAt: args.queuedAt }),
      ...(args.inboxHead === undefined ? {} : { inboxHead: args.inboxHead }),
      ...(args.drainInput === undefined ? {} : { drainInput: args.drainInput }),
    })
    .then(() => {
      args.refreshBranches()
    })
    .catch((error) => {
      logDriveFault({ deps: args.deps, error })
      args.onFault()
    })
    .finally(() => {
      args.onSettled()
    })
}
