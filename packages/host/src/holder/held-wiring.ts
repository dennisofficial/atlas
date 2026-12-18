import type { ThreadId } from '@dltech/atlas-core'

import { CrewRoom } from './crew'
import type { HeldActions } from './held-actions'
import { recordHeldEndings } from './held-record'
import { HeldObservation } from './held-observation'
import { wireHeldLoop } from './held-runner'
import { releaseDraftOf } from './inbox-intake-glue'
import { EIntakeScope } from './intake-scope'
import type { HeldSessionDeps } from './held-session-deps'
import type { HeldTurns } from './held-turns'
import type { SessionRuntime } from './ports'
import type { LeaseLostError } from './record/lease-lost-error'
import type { SessionRecord } from './record/record-adapter'
import type { HeldRotation } from './rotation'

export const wireHeldRun = (args: {
  deps: HeldSessionDeps
  runtime: SessionRuntime
  record: SessionRecord
  threadId: ThreadId
  epoch: number
  signal: AbortSignal
  turns: HeldTurns
  rotation: HeldRotation
  actions: HeldActions
  draining(): boolean
  contextReady?(): Promise<void>
  restoreRunning?(): Promise<void>
  request(): void
  onLeaseLost(error: LeaseLostError): void
}): { crew: CrewRoom; observation: HeldObservation; wired: ReturnType<typeof wireHeldLoop> } => {
  const crew = new CrewRoom({
    deps: args.deps,
    runtime: args.runtime,
    parentRecord: args.record,
    parentThreadId: args.threadId,
    epoch: args.epoch,
    signal: args.signal,
    onLeaseLost: args.onLeaseLost,
  })
  const wired = wireHeldLoop({
    deps: args.deps,
    runtime: args.runtime,
    record: args.record,
    turns: args.turns,
    threadId: args.threadId,
    signal: args.signal,
    epoch: args.epoch,
    crew: crew.port(),
    crewRunning: () => crew.runningCount(),
    isDraining: args.draining,
    childrenRunning: () => crew.runningCount(),
    rotation: args.rotation,
  })
  const observation = new HeldObservation({
    deps: args.deps,
    runtime: args.runtime,
    record: args.record,
    threadId: args.threadId,
    branches: wired.branches,
    oom: wired.oom,
    podSamples: wired.podSamples,
    ...(args.contextReady === undefined ? {} : { contextReady: args.contextReady }),
    ...(args.restoreRunning === undefined ? {} : { restoreRunning: args.restoreRunning }),
    request: args.request,
  })
  observation.start()
  args.actions.attach({
    logStaged: wired.logStaged,
    runCommands: wired.runCommands,
    retryChild: (agentId) => crew.retry({ agentId }),
    settleWakeRetries: wired.settleWakeRetries,
    recordHeldEndings: (held) =>
      recordHeldEndings({
        ...held,
        record: args.record,
        threadId: args.threadId,
        runId: () => args.deps.ids.nextRunId(),
        release: releaseDraftOf({
          scope: EIntakeScope.Main,
          crewRunning: () => crew.runningCount(),
        }),
      }),
    drainInput: wired.drainInput,
  })
  return { crew, observation, wired }
}
