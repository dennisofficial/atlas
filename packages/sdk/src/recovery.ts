import type { IdPort, ThreadId } from '@dltech/atlas-core'
import {
  crashSettlePolicyOf,
  enterThread,
  settleCrashedCalls,
  type LoopTurnRunner,
  type PauseSignal,
  type TurnOutcome,
} from '@dltech/atlas-agent'

import type { Tooling } from './tools'
import type { SdkRecord } from './store-record'

export const recoverThread = async (args: {
  record: SdkRecord
  ids: IdPort
  threadId: ThreadId
  tooling: Tooling
}): Promise<void> => {
  await settleCrashedCalls({
    record: args.record,
    ids: args.ids,
    threadId: args.threadId,
    settleOf: (call) =>
      crashSettlePolicyOf({
        call,
        effectOf: (name) => args.tooling.registry.find(name)?.effect,
      }),
  })
}

export const driveThread = (args: {
  runner: LoopTurnRunner
  threadId: ThreadId
  pause?: PauseSignal | undefined
  signal: AbortSignal
  resume: boolean
}): Promise<TurnOutcome> => enterThread(args)
