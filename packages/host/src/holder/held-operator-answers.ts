import type { ThreadId } from '@dltech/atlas-core'

import type { HeldSessionDeps } from './held-session-deps'
import { operatorAnswersOf, type OperatorAnswerIntake } from './operator-answer'
import type { SessionRuntime } from './ports'
import type { SessionRecord } from './record/record-adapter'

export const heldOperatorAnswersOf = (args: {
  deps: HeldSessionDeps
  runtime: SessionRuntime
  record: SessionRecord
  threadId: ThreadId
}): OperatorAnswerIntake | undefined => {
  const { deps, runtime } = args
  if (deps.operator === undefined) return undefined
  return operatorAnswersOf({
    calls: runtime.remoteCalls,
    sessionId: deps.sessionId,
    threadId: args.threadId,
    sessionDir: deps.operator.sessionDir,
    openValue: deps.operator.openValue,
    record: args.record,
    newRunId: () => deps.ids.nextRunId(),
    podReady: async (signal) => {
      const gate = runtime.workspaceGate
      if (gate === undefined) return true
      return (await gate.wait(signal)).state === 'prepared'
    },
  })
}
