import { preparedBeforeOfState, type ThreadId } from '@dltech/atlas-core'
import { logFieldsOf } from '@dltech/atlas-observability'

import type { HeldSessionDeps } from './held-session-deps'
import type { SessionRuntime } from './ports'
import type { AppendBody } from './record/append-drafts'
import type { SessionRecord } from './record/record-adapter'
import { awaitWakeWithSpan } from './wake-wait-span'

export const recordHeldWake = (args: {
  deps: HeldSessionDeps
  record: SessionRecord
  threadId: ThreadId
  runtime: SessionRuntime
  signal: AbortSignal
}): void => {
  const append = async (drafts: readonly AppendBody[]): Promise<void> => {
    try {
      await args.record.append({
        threadId: args.record.threadId,
        runId: args.deps.ids.nextRunId(),
        drafts,
      })
    } catch (error) {
      args.deps.log?.warn({
        source: 'holder.wake',
        message: `recording the sandbox wake on ${args.deps.sessionId} failed`,
        ...logFieldsOf({ error }),
      })
    }
  }
  void awaitWakeWithSpan({
    sessionId: args.deps.sessionId,
    threadId: args.threadId,
    trace: args.runtime.trace,
    watch: args.runtime.sandboxWake,
    gate: args.runtime.workspaceGate,
    preparedBefore: preparedBeforeOfState(args.record.eventCache().hostState()),
    signal: args.signal,
    timers: args.deps.timers,
    ids: args.deps.ids,
    append,
    log: args.deps.log,
  }).catch(() => undefined)
}
