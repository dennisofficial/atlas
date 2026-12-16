import type { ThreadId } from '@dltech/atlas-core'

import type { PauseSignal } from './pause-signal'
import type { TurnOutcome } from './turn-outcome'
import type { TurnRunner } from './turn-runner.port'

export type ThreadEntryArgs = {
  threadId: ThreadId
  signal?: AbortSignal | undefined
  pause?: PauseSignal | undefined
  queuedAt?: string | undefined
}

export const enterThread = (
  args: ThreadEntryArgs & {
    runner: TurnRunner
    resume: boolean
  },
): Promise<TurnOutcome> => {
  const run = {
    threadId: args.threadId,
    ...(args.signal === undefined ? {} : { signal: args.signal }),
    ...(args.pause === undefined ? {} : { pause: args.pause }),
    ...(args.queuedAt === undefined ? {} : { queuedAt: args.queuedAt }),
  }
  return args.resume ? args.runner.resume(run) : args.runner.runTurn(run)
}
